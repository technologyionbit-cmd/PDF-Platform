<?php
/**
 * PDF structure inspection and lossless normalisation for FPDI.
 *
 * Why: the free FPDI parser cannot read PDFs whose cross-reference table is a
 * compressed "xref stream" (PDF 1.5+) or whose objects live inside compressed
 * "object streams". Chrome, Word, LibreOffice, macOS etc. produce such files by
 * default, so every FPDI-based tool failed on them.
 *
 * What: FhPdfStructure reads the xref chain (classic tables, xref streams,
 * hybrid files and /Prev chains; falls back to scanning for objects when the
 * xref is damaged), extracts every live object (including objects packed in
 * object streams) and writes an equivalent PDF with a classic xref table.
 * Object contents and stream data are copied byte-for-byte; only the file
 * container changes. Page content, fonts, images, annotations, links, form
 * fields and metadata are preserved exactly.
 *
 * Encrypted PDFs are reported, not rewritten.
 */

class FhPdfException extends RuntimeException
{
}

final class FhPdfStructure
{
    private string $data;
    private int $len;
    /** @var array<int, array{0:int,1:int,2:int}> objNum => [type(1|2), offset|stmNum, gen|index] */
    private array $xref = [];
    private ?array $trailer = null;   // parsed dictionary node
    private string $xrefKind = 'table';
    private bool $usesObjectStreams = false;
    private bool $hybrid = false;
    private ?array $reconstructed = null;
    private array $objStmCache = [];
    private array $objCache = [];
    private string $version = '1.4';

    private function __construct(string $data)
    {
        $this->data = $data;
        $this->len = strlen($data);
        $headerPos = strpos(substr($data, 0, 1024), '%PDF-');
        if ($headerPos === false) {
            throw new FhPdfException('Missing PDF header.');
        }
        if (preg_match('/%PDF-(\d\.\d)/', substr($data, $headerPos, 10), $m)) {
            $this->version = $m[1];
        }
        $this->loadXref();
    }

    public static function fromFile(string $path): self
    {
        $data = @file_get_contents($path);
        if ($data === false) {
            throw new FhPdfException('Unable to read PDF.');
        }
        return new self($data);
    }

    public static function fromString(string $data): self
    {
        return new self($data);
    }

    /** Lightweight structural summary used by upload validation. */
    public static function inspectFile(string $path): array
    {
        return self::fromFile($path)->summary();
    }

    public function summary(): array
    {
        $encrypted = $this->trailer !== null && $this->dictGet($this->trailer, 'Encrypt') !== null;
        $pages = -1;
        if (!$encrypted) {
            $pages = $this->countPages();
        }
        return [
            'version' => $this->version,
            'xref' => $this->xrefKind,
            'object_streams' => $this->usesObjectStreams,
            'hybrid' => $this->hybrid,
            'encrypted' => $encrypted,
            'objects' => count($this->xref),
            'pages' => $pages,
            'needs_normalization' => !$encrypted && ($this->xrefKind !== 'table' || $this->usesObjectStreams || $this->hybrid),
        ];
    }

    /**
     * The encryption dictionary's password-checking fields (strings as raw bytes), or null when
     * the file is not encrypted. Used by Unlock PDF to check a password before any processing.
     * Throws FhPdfException when the dictionary cannot be read.
     *
     * @return array{filter: string, v: int, r: int, length: int, p: int, o: string, u: string,
     *               encrypt_metadata: bool, id: string}|null
     */
    public function encryption(): ?array
    {
        $entry = $this->dictGet($this->trailer, 'Encrypt');
        if ($entry === null) {
            return null;
        }
        [$dict, $src] = $this->resolveWithSource($entry, $this->trailer['src'] ?? null);
        if ($dict === null || $dict['t'] !== 'dict') {
            throw new FhPdfException('Unreadable encryption dictionary.');
        }
        $filter = $this->resolve($this->dictGet($dict, 'Filter'));
        $encryptMetadata = $this->resolve($this->dictGet($dict, 'EncryptMetadata'));
        $idEntry = $this->dictGet($this->trailer, 'ID');
        [$ids, $idSrc] = $idEntry === null ? [null, null] : $this->resolveWithSource($idEntry, $this->trailer['src'] ?? null);
        $firstId = ($ids !== null && $ids['t'] === 'array') ? ($ids['items'][0] ?? null) : null;
        return [
            'filter' => ($filter !== null && $filter['t'] === 'name') ? $filter['v'] : '',
            'v' => $this->intValue($this->dictGet($dict, 'V')) ?? 0,
            'r' => $this->intValue($this->dictGet($dict, 'R')) ?? 0,
            'length' => $this->intValue($this->dictGet($dict, 'Length')) ?? 40,
            'p' => $this->intValue($this->dictGet($dict, 'P')) ?? 0,
            'o' => $this->stringBytes($this->dictGet($dict, 'O'), $src),
            'u' => $this->stringBytes($this->dictGet($dict, 'U'), $src),
            'encrypt_metadata' => !($encryptMetadata !== null && $encryptMetadata['t'] === 'bool' && $encryptMetadata['v'] === false),
            'id' => $this->stringBytes($firstId, $idSrc),
        ];
    }

    /** Follow one indirect reference, keeping the text the resulting node's offsets refer to. */
    private function resolveWithSource(array $node, ?string $src): array
    {
        if ($node['t'] !== 'ref') {
            return [$node, $src];
        }
        $object = $this->getObject($node['n']);
        return $object === null ? [null, null] : [$object['node'], $object['src']];
    }

    /** Bytes of a literal or hex string node (empty for anything else). */
    private function stringBytes(?array $node, ?string $src): string
    {
        if ($node === null) {
            return '';
        }
        [$node, $src] = $this->resolveWithSource($node, $src);
        if ($node === null || ($node['t'] !== 'str' && $node['t'] !== 'hex')) {
            return '';
        }
        $text = $src !== null ? substr($src, $node['s'], $node['e'] - $node['s']) : $this->nodeText($node);
        if ($node['t'] === 'hex') {
            $hex = preg_replace('/[^0-9A-Fa-f]/', '', substr($text, 1, -1));
            return (string)hex2bin(strlen($hex) % 2 ? $hex . '0' : $hex);
        }
        return self::unescapeLiteral(substr($text, 1, -1));
    }

    /** Literal string escapes (\n, \ddd, line continuations, ...) to bytes. */
    private static function unescapeLiteral(string $body): string
    {
        $escapes = ['n' => "\n", 'r' => "\r", 't' => "\t", 'b' => "\x08", 'f' => "\f", '(' => '(', ')' => ')', '\\' => '\\'];
        $out = '';
        $length = strlen($body);
        for ($i = 0; $i < $length; $i++) {
            if ($body[$i] !== '\\' || $i + 1 >= $length) {
                $out .= $body[$i];
                continue;
            }
            $next = $body[++$i];
            if (isset($escapes[$next])) {
                $out .= $escapes[$next];
            } elseif ($next >= '0' && $next <= '7') {
                $octal = $next;
                while (strlen($octal) < 3 && $i + 1 < $length && $body[$i + 1] >= '0' && $body[$i + 1] <= '7') {
                    $octal .= $body[++$i];
                }
                $out .= chr(octdec($octal) & 0xFF);
            } elseif ($next === "\r") {
                if ($i + 1 < $length && $body[$i + 1] === "\n") {
                    $i++;
                }
            } elseif ($next !== "\n") {
                $out .= $next;
            }
        }
        return $out;
    }

    // ------------------------------------------------------------------
    // Lexing / parsing
    // ------------------------------------------------------------------

    private static function isWs(string $c): bool
    {
        return $c === ' ' || $c === "\n" || $c === "\r" || $c === "\t" || $c === "\f" || $c === "\0";
    }

    private static function isDelim(string $c): bool
    {
        return strpos("()<>[]{}/%", $c) !== false;
    }

    private function skipWs(int $pos, ?string $data = null): int
    {
        $data ??= $this->data;
        $len = strlen($data);
        while ($pos < $len) {
            $c = $data[$pos];
            if (self::isWs($c)) {
                $pos++;
            } elseif ($c === '%') {
                while ($pos < $len && $data[$pos] !== "\n" && $data[$pos] !== "\r") {
                    $pos++;
                }
            } else {
                break;
            }
        }
        return $pos;
    }

    /**
     * Parse one PDF value starting at $pos (after optional whitespace).
     * Returns a node: ['t' => type, 's' => start, 'e' => end, ...].
     * Types: dict(entries: list of [rawKey, key, node]), array(items), ref(n,g),
     * num(v), name(v), str, hex, bool, null, kw(v).
     */
    private function parseValue(int $pos, ?string $data = null, int $depth = 0): array
    {
        $data ??= $this->data;
        $len = strlen($data);
        if ($depth > 200) {
            throw new FhPdfException('PDF nesting too deep.');
        }
        $pos = $this->skipWs($pos, $data);
        if ($pos >= $len) {
            throw new FhPdfException('Unexpected end of data.');
        }
        $start = $pos;
        $c = $data[$pos];

        if ($c === '<' && ($data[$pos + 1] ?? '') === '<') {
            $pos += 2;
            $entries = [];
            while (true) {
                $pos = $this->skipWs($pos, $data);
                if ($pos >= $len) {
                    throw new FhPdfException('Unterminated dictionary.');
                }
                if ($data[$pos] === '>' && ($data[$pos + 1] ?? '') === '>') {
                    $pos += 2;
                    break;
                }
                $keyNode = $this->parseValue($pos, $data, $depth + 1);
                if ($keyNode['t'] !== 'name') {
                    throw new FhPdfException('Dictionary key is not a name.');
                }
                $valNode = $this->parseValue($keyNode['e'], $data, $depth + 1);
                $entries[] = [substr($data, $keyNode['s'], $keyNode['e'] - $keyNode['s']), $keyNode['v'], $valNode];
                $pos = $valNode['e'];
            }
            return ['t' => 'dict', 's' => $start, 'e' => $pos, 'entries' => $entries];
        }
        if ($c === '[') {
            $pos++;
            $items = [];
            while (true) {
                $pos = $this->skipWs($pos, $data);
                if ($pos >= $len) {
                    throw new FhPdfException('Unterminated array.');
                }
                if ($data[$pos] === ']') {
                    $pos++;
                    break;
                }
                $item = $this->parseValue($pos, $data, $depth + 1);
                $items[] = $item;
                $pos = $item['e'];
            }
            // Collapse "n g R" triples into references.
            $out = [];
            for ($i = 0, $n = count($items); $i < $n; $i++) {
                if ($i + 2 < $n && $items[$i]['t'] === 'num' && $items[$i + 1]['t'] === 'num'
                    && $items[$i + 2]['t'] === 'kw' && $items[$i + 2]['v'] === 'R') {
                    $out[] = ['t' => 'ref', 's' => $items[$i]['s'], 'e' => $items[$i + 2]['e'], 'n' => (int)$items[$i]['v'], 'g' => (int)$items[$i + 1]['v']];
                    $i += 2;
                } else {
                    $out[] = $items[$i];
                }
            }
            return ['t' => 'array', 's' => $start, 'e' => $pos, 'items' => $out];
        }
        if ($c === '(') {
            $pos++;
            $level = 1;
            while ($pos < $len && $level > 0) {
                $ch = $data[$pos];
                if ($ch === '\\') {
                    $pos += 2;
                    continue;
                }
                if ($ch === '(') {
                    $level++;
                } elseif ($ch === ')') {
                    $level--;
                }
                $pos++;
            }
            if ($level !== 0) {
                throw new FhPdfException('Unterminated string.');
            }
            return ['t' => 'str', 's' => $start, 'e' => $pos];
        }
        if ($c === '<') {
            $end = strpos($data, '>', $pos + 1);
            if ($end === false) {
                throw new FhPdfException('Unterminated hex string.');
            }
            return ['t' => 'hex', 's' => $start, 'e' => $end + 1];
        }
        if ($c === '/') {
            $pos++;
            while ($pos < $len && !self::isWs($data[$pos]) && !self::isDelim($data[$pos])) {
                $pos++;
            }
            $raw = substr($data, $start + 1, $pos - $start - 1);
            $name = preg_replace_callback('/#([0-9A-Fa-f]{2})/', fn($m) => chr(hexdec($m[1])), $raw);
            return ['t' => 'name', 's' => $start, 'e' => $pos, 'v' => $name];
        }
        if ($c === ')' || $c === '>' || $c === ']' || $c === '{' || $c === '}') {
            throw new FhPdfException('Unexpected delimiter.');
        }
        // Number or keyword
        while ($pos < $len && !self::isWs($data[$pos]) && !self::isDelim($data[$pos])) {
            $pos++;
        }
        $token = substr($data, $start, $pos - $start);
        if (preg_match('/^[+-]?(\d+\.?\d*|\.\d+)$/', $token)) {
            // Look ahead for "g R" to form an indirect reference.
            if (preg_match('/^\d+$/', $token)) {
                $p2 = $this->skipWs($pos, $data);
                if (preg_match('/\G(\d+)/', $data, $m2, 0, $p2)) {
                    $p3 = $this->skipWs($p2 + strlen($m2[1]), $data);
                    if (($data[$p3] ?? '') === 'R' && ($p3 + 1 >= $len || self::isWs($data[$p3 + 1]) || self::isDelim($data[$p3 + 1]))) {
                        return ['t' => 'ref', 's' => $start, 'e' => $p3 + 1, 'n' => (int)$token, 'g' => (int)$m2[1]];
                    }
                }
            }
            return ['t' => 'num', 's' => $start, 'e' => $pos, 'v' => $token + 0];
        }
        if ($token === 'true' || $token === 'false') {
            return ['t' => 'bool', 's' => $start, 'e' => $pos, 'v' => $token === 'true'];
        }
        if ($token === 'null') {
            return ['t' => 'null', 's' => $start, 'e' => $pos];
        }
        if ($token === '') {
            throw new FhPdfException('Unexpected character in PDF.');
        }
        return ['t' => 'kw', 's' => $start, 'e' => $pos, 'v' => $token];
    }

    private function dictGet(?array $dict, string $key): ?array
    {
        if ($dict === null || $dict['t'] !== 'dict') {
            return null;
        }
        foreach ($dict['entries'] as [$raw, $k, $node]) {
            if ($k === $key) {
                return $node;
            }
        }
        return null;
    }

    /** Resolve a node (following indirect references) to a direct node. */
    private function resolve(?array $node, int $depth = 0): ?array
    {
        if ($node === null) {
            return null;
        }
        if ($node['t'] === 'ref') {
            if ($depth > 32) {
                throw new FhPdfException('Reference loop.');
            }
            $obj = $this->getObject($node['n']);
            return $obj === null ? null : $this->resolve($obj['node'], $depth + 1);
        }
        return $node;
    }

    private function intValue(?array $node): ?int
    {
        $node = $this->resolve($node);
        return ($node !== null && $node['t'] === 'num') ? (int)$node['v'] : null;
    }

    private function nodeText(array $node, ?string $data = null): string
    {
        $data ??= $this->data;
        return substr($data, $node['s'], $node['e'] - $node['s']);
    }

    // ------------------------------------------------------------------
    // Cross-reference loading
    // ------------------------------------------------------------------

    private function loadXref(): void
    {
        $tailStart = max(0, $this->len - 4096);
        $tail = substr($this->data, $tailStart);
        $sx = strrpos($tail, 'startxref');
        $ok = false;
        if ($sx !== false && preg_match('/startxref\s+(\d+)/', $tail, $m, 0, $sx)) {
            try {
                $this->loadSectionChain((int)$m[1]);
                $ok = $this->trailer !== null && $this->dictGet($this->trailer, 'Root') !== null;
            } catch (FhPdfException $e) {
                $ok = false;
            }
        }
        if (!$ok) {
            $this->reconstruct();
        }
    }

    private function loadSectionChain(int $offset): void
    {
        $visited = [];
        $first = true;
        $guard = 0;
        while ($offset !== null) {
            if (isset($visited[$offset]) || ++$guard > 500) {
                break; // cyclic /Prev chain: stop, keep what we have
            }
            $visited[$offset] = true;
            [$trailer, $prev, $xrefStm] = $this->loadSection($offset, $first);
            if ($first) {
                $this->trailer = $trailer;
                $first = false;
            }
            if ($xrefStm !== null) {
                $this->hybrid = true;
                $this->loadSection($xrefStm, false, true);
            }
            $offset = $prev;
        }
    }

    /** Returns [trailerDict, prevOffset|null, xrefStmOffset|null]. Entries never overwrite newer ones. */
    private function loadSection(int $offset, bool $isNewest, bool $overrideFree = false): array
    {
        if ($offset <= 0 || $offset >= $this->len) {
            throw new FhPdfException('Invalid xref offset.');
        }
        $pos = $this->skipWs($offset);
        if (substr($this->data, $pos, 4) === 'xref') {
            return $this->loadTableSection($pos + 4);
        }
        if (preg_match('/\G(\d+)\s+(\d+)\s+obj\b/', $this->data, $m, 0, $pos)) {
            return $this->loadStreamSection($pos, $overrideFree);
        }
        throw new FhPdfException('xref not found at offset.');
    }

    private function loadTableSection(int $pos): array
    {
        while (true) {
            $pos = $this->skipWs($pos);
            if (substr($this->data, $pos, 7) === 'trailer') {
                $trailer = $this->parseValue($pos + 7);
                break;
            }
            if (!preg_match('/\G(\d+)\s+(\d+)[ \t]*[\r\n]+/', $this->data, $m, 0, $pos)) {
                throw new FhPdfException('Malformed xref table.');
            }
            $startNum = (int)$m[1];
            $count = (int)$m[2];
            $pos += strlen($m[0]);
            for ($i = 0; $i < $count; $i++) {
                $pos = $this->skipWs($pos);
                if (!preg_match('/\G(\d{1,10})\s+(\d{1,5})\s+([nf])/', $this->data, $e, 0, $pos)) {
                    throw new FhPdfException('Malformed xref entry.');
                }
                $pos += strlen($e[0]);
                $num = $startNum + $i;
                if ($num === 0 || isset($this->xref[$num])) {
                    continue;
                }
                if ($e[3] === 'n') {
                    $this->xref[$num] = [1, (int)$e[1], (int)$e[2]];
                } else {
                    $this->xref[$num] = [0, 0, 0];
                }
            }
        }
        if ($trailer['t'] !== 'dict') {
            throw new FhPdfException('Malformed trailer.');
        }
        $prev = $this->dictGet($trailer, 'Prev');
        $xrefStm = $this->dictGet($trailer, 'XRefStm');
        return [
            $trailer,
            ($prev && $prev['t'] === 'num') ? (int)$prev['v'] : null,
            ($xrefStm && $xrefStm['t'] === 'num') ? (int)$xrefStm['v'] : null,
        ];
    }

    private function loadStreamSection(int $pos, bool $overrideFree = false): array
    {
        [$dict, $raw] = $this->readStreamObjectAt($pos);
        $type = $this->dictGet($dict, 'Type');
        if (!$type || $type['t'] !== 'name' || $type['v'] !== 'XRef') {
            throw new FhPdfException('Object at xref offset is not an xref stream.');
        }
        if ($this->xrefKind === 'table' && $this->trailer === null) {
            $this->xrefKind = 'stream';
        }
        $decoded = $this->decodeStream($dict, $raw);
        $wNode = $this->dictGet($dict, 'W');
        if (!$wNode || $wNode['t'] !== 'array' || count($wNode['items']) < 3) {
            throw new FhPdfException('Invalid /W in xref stream.');
        }
        $w = array_map(fn($n) => (int)$n['v'], array_slice($wNode['items'], 0, 3));
        $rowLen = $w[0] + $w[1] + $w[2];
        if ($rowLen <= 0) {
            throw new FhPdfException('Invalid xref stream widths.');
        }
        $size = $this->intValue($this->dictGet($dict, 'Size')) ?? 0;
        $indexNode = $this->dictGet($dict, 'Index');
        $index = [];
        if ($indexNode && $indexNode['t'] === 'array') {
            foreach ($indexNode['items'] as $it) {
                $index[] = (int)$it['v'];
            }
        } else {
            $index = [0, $size];
        }
        $p = 0;
        $dlen = strlen($decoded);
        for ($s = 0; $s + 1 < count($index); $s += 2) {
            $startNum = $index[$s];
            $count = $index[$s + 1];
            for ($i = 0; $i < $count; $i++) {
                if ($p + $rowLen > $dlen) {
                    break 2;
                }
                $f = [];
                $q = $p;
                foreach ($w as $width) {
                    $v = 0;
                    for ($b = 0; $b < $width; $b++) {
                        $v = ($v << 8) | ord($decoded[$q++]);
                    }
                    $f[] = $v;
                }
                $p += $rowLen;
                $typeVal = $w[0] === 0 ? 1 : $f[0];
                $num = $startNum + $i;
                // Hybrid files: /XRefStm entries replace the table's free placeholders.
                if ($num === 0 || (isset($this->xref[$num]) && !($overrideFree && $this->xref[$num][0] === 0))) {
                    continue;
                }
                if ($typeVal === 1) {
                    $this->xref[$num] = [1, $f[1], $f[2]];
                } elseif ($typeVal === 2) {
                    $this->xref[$num] = [2, $f[1], $f[2]];
                    $this->usesObjectStreams = true;
                } else {
                    $this->xref[$num] = [0, 0, 0];
                }
            }
        }
        $prev = $this->dictGet($dict, 'Prev');
        return [$dict, ($prev && $prev['t'] === 'num') ? (int)$prev['v'] : null, null];
    }

    /** Rebuild the object map by scanning the file (damaged / missing xref). */
    private function reconstruct(): void
    {
        $this->xref = [];
        $this->xrefKind = 'reconstructed';
        if (!preg_match_all('/(?<![0-9])(\d{1,10})\s+(\d{1,5})\s+obj\b/', $this->data, $mm, PREG_OFFSET_CAPTURE)) {
            throw new FhPdfException('No PDF objects found.');
        }
        foreach ($mm[0] as $i => $match) {
            $num = (int)$mm[1][$i][0];
            if ($num > 0) {
                $this->xref[$num] = [1, $match[1], (int)$mm[2][$i][0]]; // later definitions win
            }
        }
        // Objects stored inside object streams.
        foreach (array_keys($this->xref) as $num) {
            try {
                $obj = $this->getObject($num);
            } catch (FhPdfException $e) {
                continue;
            }
            if ($obj && $obj['stream'] !== null) {
                $type = $this->dictGet($obj['node'], 'Type');
                if ($type && $type['t'] === 'name' && $type['v'] === 'ObjStm') {
                    try {
                        foreach ($this->objStmIndex($num) as $idx => [$childNum]) {
                            if (!isset($this->xref[$childNum])) {
                                $this->xref[$childNum] = [2, $num, $idx];
                                $this->usesObjectStreams = true;
                            }
                        }
                    } catch (FhPdfException $e) {
                        // skip broken object stream
                    }
                }
            }
        }
        $this->objCache = [];
        // Trailer: last "trailer" dictionary with /Root, or last xref stream dict, or synthesise.
        $this->trailer = null;
        $pos = strrpos($this->data, 'trailer');
        while ($pos !== false) {
            try {
                $t = $this->parseValue($pos + 7);
                if ($t['t'] === 'dict' && $this->dictGet($t, 'Root')) {
                    $this->trailer = $t;
                    break;
                }
            } catch (FhPdfException $e) {
            }
            $pos = $pos > 0 ? strrpos(substr($this->data, 0, $pos), 'trailer') : false;
        }
        if ($this->trailer === null) {
            foreach (array_reverse(array_keys($this->xref)) as $num) {
                try {
                    $obj = $this->getObject($num);
                } catch (FhPdfException $e) {
                    continue;
                }
                if (!$obj || $obj['node']['t'] !== 'dict') {
                    continue;
                }
                $type = $this->dictGet($obj['node'], 'Type');
                if ($type && $type['t'] === 'name' && $type['v'] === 'XRef' && $this->dictGet($obj['node'], 'Root')) {
                    $this->trailer = $obj['node'] + ['src' => $obj['src']];
                    break;
                }
                if ($type && $type['t'] === 'name' && $type['v'] === 'Catalog') {
                    $txt = "<< /Root {$num} 0 R >>";
                    $this->trailer = $this->parseValue(0, $txt) + ['src' => $txt];
                    break;
                }
            }
        }
        if ($this->trailer === null) {
            throw new FhPdfException('PDF catalog not found.');
        }
    }

    // ------------------------------------------------------------------
    // Objects and streams
    // ------------------------------------------------------------------

    /**
     * Read "n g obj <dict> stream ... endstream" at $pos.
     * Returns [dictNode, rawStreamBytes].
     */
    private function readStreamObjectAt(int $pos): array
    {
        if (!preg_match('/\G(\d+)\s+(\d+)\s+obj\b/', $this->data, $m, 0, $pos)) {
            throw new FhPdfException('Object header expected.');
        }
        $dict = $this->parseValue($pos + strlen($m[0]));
        if ($dict['t'] !== 'dict') {
            throw new FhPdfException('Stream dictionary expected.');
        }
        $raw = $this->streamDataAfter($dict['e'], $dict);
        if ($raw === null) {
            throw new FhPdfException('Stream expected.');
        }
        return [$dict, $raw];
    }

    /** If a stream follows a dictionary ending at $pos, return its raw bytes. */
    private function streamDataAfter(int $pos, array $dict): ?string
    {
        $p = $this->skipWs($pos);
        if (substr($this->data, $p, 6) !== 'stream') {
            return null;
        }
        $p += 6;
        if (($this->data[$p] ?? '') === "\r") {
            $p++;
        }
        if (($this->data[$p] ?? '') === "\n") {
            $p++;
        }
        $length = null;
        $lnode = $this->dictGet($dict, 'Length');
        if ($lnode !== null) {
            try {
                $length = $this->intValue($lnode);
            } catch (FhPdfException $e) {
                $length = null;
            }
        }
        if ($length !== null && $length >= 0 && $p + $length <= $this->len) {
            $after = $this->skipWs($p + $length);
            if (substr($this->data, $after, 9) === 'endstream') {
                return substr($this->data, $p, $length);
            }
        }
        // /Length missing or wrong: find the terminating keyword.
        $end = strpos($this->data, 'endstream', $p);
        if ($end === false) {
            throw new FhPdfException('Unterminated stream.');
        }
        $raw = substr($this->data, $p, $end - $p);
        if (substr($raw, -2) === "\r\n") {
            $raw = substr($raw, 0, -2);
        } elseif (substr($raw, -1) === "\n" || substr($raw, -1) === "\r") {
            $raw = substr($raw, 0, -1);
        }
        return $raw;
    }

    /**
     * Get object $num: ['node' => parsed value, 'src' => text the node offsets refer to,
     * 'stream' => raw bytes|null, 'gen' => int]. Returns null for free/missing objects.
     */
    private function getObject(int $num): ?array
    {
        if (array_key_exists($num, $this->objCache)) {
            return $this->objCache[$num];
        }
        $entry = $this->xref[$num] ?? null;
        $result = null;
        if ($entry !== null && $entry[0] === 1) {
            $result = $this->readDirectObject($num, $entry[1]);
            if ($result === null && $this->xrefKind !== 'reconstructed') {
                $result = $this->findObjectByScan($num);
            }
        } elseif ($entry !== null && $entry[0] === 2) {
            $result = $this->readCompressedObject($num, $entry[1], $entry[2]);
        }
        return $this->objCache[$num] = $result;
    }

    private function readDirectObject(int $num, int $offset): ?array
    {
        if ($offset < 0 || $offset >= $this->len) {
            return null;
        }
        $pos = $this->skipWs($offset);
        if (!preg_match('/\G(\d+)\s+(\d+)\s+obj\b/', $this->data, $m, 0, $pos) || (int)$m[1] !== $num) {
            return null;
        }
        $node = $this->parseValue($pos + strlen($m[0]));
        $stream = null;
        if ($node['t'] === 'dict') {
            $stream = $this->streamDataAfter($node['e'], $node);
        }
        return ['node' => $node, 'src' => null, 'stream' => $stream, 'gen' => (int)$m[2]];
    }

    private function findObjectByScan(int $num): ?array
    {
        if (!preg_match_all('/(?<![0-9])' . $num . '\s+(\d{1,5})\s+obj\b/', $this->data, $mm, PREG_OFFSET_CAPTURE)) {
            return null;
        }
        $last = end($mm[0]);
        return $this->readDirectObject($num, $last[1]);
    }

    /** Parse the header of object stream $stmNum: list of [objNum, offset]. */
    private function objStmIndex(int $stmNum): array
    {
        if (!isset($this->objStmCache[$stmNum])) {
            $stm = $this->getObject($stmNum);
            if ($stm === null || $stm['stream'] === null) {
                throw new FhPdfException('Object stream missing.');
            }
            $decoded = $this->decodeStream($stm['node'], $stm['stream']);
            $n = $this->intValue($this->dictGet($stm['node'], 'N')) ?? 0;
            $first = $this->intValue($this->dictGet($stm['node'], 'First')) ?? 0;
            $header = substr($decoded, 0, $first);
            preg_match_all('/\d+/', $header, $nums);
            $pairs = [];
            for ($i = 0; $i + 1 < count($nums[0]) && count($pairs) < $n; $i += 2) {
                $pairs[] = [(int)$nums[0][$i], (int)$nums[0][$i + 1]];
            }
            $this->objStmCache[$stmNum] = ['decoded' => $decoded, 'first' => $first, 'pairs' => $pairs];
        }
        return $this->objStmCache[$stmNum]['pairs'];
    }

    private function readCompressedObject(int $num, int $stmNum, int $index): ?array
    {
        $pairs = $this->objStmIndex($stmNum);
        $info = $this->objStmCache[$stmNum];
        $idx = null;
        if (isset($pairs[$index]) && $pairs[$index][0] === $num) {
            $idx = $index;
        } else {
            foreach ($pairs as $i => [$n]) {
                if ($n === $num) {
                    $idx = $i;
                    break;
                }
            }
        }
        if ($idx === null) {
            return null;
        }
        $start = $info['first'] + $pairs[$idx][1];
        $end = isset($pairs[$idx + 1]) ? $info['first'] + $pairs[$idx + 1][1] : strlen($info['decoded']);
        $text = substr($info['decoded'], $start, max(0, $end - $start));
        $node = $this->parseValue(0, $text);
        return ['node' => $node, 'src' => $text, 'stream' => null, 'gen' => 0];
    }

    /** Decode a stream (FlateDecode + PNG/TIFF predictors) used by xref/object streams. */
    private function decodeStream(array $dict, string $raw): string
    {
        $filter = $this->resolve($this->dictGet($dict, 'Filter'));
        $filters = [];
        if ($filter !== null) {
            if ($filter['t'] === 'name') {
                $filters[] = $filter['v'];
            } elseif ($filter['t'] === 'array') {
                foreach ($filter['items'] as $f) {
                    $filters[] = $f['v'] ?? '';
                }
            }
        }
        $parms = $this->resolve($this->dictGet($dict, 'DecodeParms'));
        if ($parms !== null && $parms['t'] === 'array') {
            $parms = $this->resolve($parms['items'][0] ?? null);
        }
        $data = $raw;
        foreach ($filters as $f) {
            if ($f === 'FlateDecode' || $f === 'Fl') {
                $data = self::inflate($data);
            } else {
                throw new FhPdfException('Unsupported filter in structural stream: ' . $f);
            }
        }
        if ($parms !== null && $parms['t'] === 'dict') {
            $predictor = $this->intValue($this->dictGet($parms, 'Predictor')) ?? 1;
            if ($predictor >= 10) {
                $columns = $this->intValue($this->dictGet($parms, 'Columns')) ?? 1;
                $colors = $this->intValue($this->dictGet($parms, 'Colors')) ?? 1;
                $bpc = $this->intValue($this->dictGet($parms, 'BitsPerComponent')) ?? 8;
                $data = self::pngUnpredict($data, $columns, $colors, $bpc);
            } elseif ($predictor === 2) {
                throw new FhPdfException('TIFF predictor not supported in structural stream.');
            }
        }
        return $data;
    }

    private static function inflate(string $data): string
    {
        $out = @gzuncompress($data);
        if ($out !== false) {
            return $out;
        }
        // Tolerate truncated / trailing-garbage zlib data.
        $ctx = @inflate_init(ZLIB_ENCODING_DEFLATE);
        if ($ctx !== false) {
            $out = @inflate_add($ctx, $data, ZLIB_SYNC_FLUSH);
            if (is_string($out) && $out !== '') {
                return $out;
            }
        }
        $out = @gzinflate(substr($data, 2));
        if ($out !== false) {
            return $out;
        }
        throw new FhPdfException('Unable to decompress stream.');
    }

    private static function pngUnpredict(string $data, int $columns, int $colors, int $bpc): string
    {
        $bpp = max(1, intdiv($colors * $bpc + 7, 8));
        $rowLen = intdiv($colors * $bpc * $columns + 7, 8);
        $out = '';
        $prev = str_repeat("\0", $rowLen);
        $len = strlen($data);
        for ($p = 0; $p + 1 + $rowLen <= $len; $p += 1 + $rowLen) {
            $type = ord($data[$p]);
            $row = substr($data, $p + 1, $rowLen);
            $cur = '';
            for ($i = 0; $i < $rowLen; $i++) {
                $x = ord($row[$i]);
                $a = $i >= $bpp ? ord($cur[$i - $bpp]) : 0;
                $b = ord($prev[$i]);
                $c = $i >= $bpp ? ord($prev[$i - $bpp]) : 0;
                switch ($type) {
                    case 0: $v = $x; break;
                    case 1: $v = $x + $a; break;
                    case 2: $v = $x + $b; break;
                    case 3: $v = $x + intdiv($a + $b, 2); break;
                    case 4:
                        $pp = $a + $b - $c;
                        $pa = abs($pp - $a); $pb = abs($pp - $b); $pc = abs($pp - $c);
                        $v = $x + (($pa <= $pb && $pa <= $pc) ? $a : ($pb <= $pc ? $b : $c));
                        break;
                    default:
                        throw new FhPdfException('Invalid PNG predictor.');
                }
                $cur .= chr($v & 0xFF);
            }
            $out .= $cur;
            $prev = $cur;
        }
        return $out;
    }

    private function countPages(): int
    {
        try {
            $root = $this->resolve($this->dictGet($this->trailerNode(), 'Root'));
            $pages = $this->resolve($this->dictGet($root, 'Pages'));
            $count = $this->intValue($this->dictGet($pages, 'Count'));
            return $count ?? 0;
        } catch (FhPdfException $e) {
            return 0;
        }
    }

    /** Trailer node with offsets relative to the main data. */
    private function trailerNode(): ?array
    {
        return $this->trailer;
    }

    private function trailerText(array $node): string
    {
        $src = $this->trailer['src'] ?? null;
        return $src !== null ? substr($src, $node['s'], $node['e'] - $node['s']) : $this->nodeText($node);
    }

    // ------------------------------------------------------------------
    // Writing
    // ------------------------------------------------------------------

    /** Serialise a dictionary, replacing /Length with the given value. */
    private function dictWithLength(array $dict, string $src, int $length): string
    {
        $parts = ['<<'];
        $seenLength = false;
        foreach ($dict['entries'] as [$rawKey, $key, $node]) {
            if ($key === 'Length') {
                $parts[] = '/Length ' . $length;
                $seenLength = true;
                continue;
            }
            $parts[] = $rawKey . ' ' . substr($src, $node['s'], $node['e'] - $node['s']);
        }
        if (!$seenLength) {
            $parts[] = '/Length ' . $length;
        }
        $parts[] = '>>';
        return implode("\n", $parts);
    }

    /**
     * Write an equivalent PDF with a classic xref table. Returns statistics.
     * Throws FhPdfException for encrypted or unreadable documents.
     */
    public function writeClassic(string $outPath): array
    {
        if ($this->trailer === null) {
            throw new FhPdfException('Missing trailer.');
        }
        if ($this->dictGet($this->trailer, 'Encrypt') !== null) {
            throw new FhPdfException('Encrypted PDFs cannot be normalised.');
        }
        $out = @fopen($outPath, 'wb');
        if (!$out) {
            throw new FhPdfException('Unable to write normalised PDF.');
        }
        $version = version_compare($this->version, '1.4', '<') ? '1.4' : $this->version;
        $offsets = [];
        $written = 0;
        $pos = 0;
        $emit = function (string $s) use ($out, &$pos) {
            fwrite($out, $s);
            $pos += strlen($s);
        };
        $emit("%PDF-{$version}\n%\xE2\xE3\xCF\xD3\n");

        $nums = array_keys($this->xref);
        sort($nums);
        $maxNum = $nums ? max($nums) : 0;
        $skipped = 0;
        foreach ($nums as $num) {
            $entry = $this->xref[$num];
            if ($entry[0] === 0) {
                continue;
            }
            $obj = $this->getObject($num);
            if ($obj === null) {
                // Missing objects are, by definition, the null object.
                $offsets[$num] = [$pos, 0];
                $emit("{$num} 0 obj\nnull\nendobj\n");
                continue;
            }
            if ($obj['node']['t'] === 'dict') {
                $type = $this->dictGet($obj['node'], 'Type');
                if ($type && $type['t'] === 'name' && ($type['v'] === 'XRef' || $type['v'] === 'ObjStm') && $obj['stream'] !== null) {
                    $skipped++;
                    continue; // container objects are replaced by the classic table
                }
            }
            $src = $obj['src'] ?? $this->data;
            $gen = $obj['gen'];
            $offsets[$num] = [$pos, $gen];
            if ($obj['stream'] !== null) {
                $dictText = $this->dictWithLength($obj['node'], $src, strlen($obj['stream']));
                $emit("{$num} {$gen} obj\n{$dictText}\nstream\n");
                $emit($obj['stream']);
                $emit("\nendstream\nendobj\n");
            } else {
                $emit("{$num} {$gen} obj\n" . substr($src, $obj['node']['s'], $obj['node']['e'] - $obj['node']['s']) . "\nendobj\n");
            }
            $written++;
        }

        $xrefPos = $pos;
        $size = $maxNum + 1;
        $emit("xref\n0 {$size}\n0000000000 65535 f\r\n");
        for ($i = 1; $i < $size; $i++) {
            if (isset($offsets[$i])) {
                $emit(sprintf("%010d %05d n\r\n", $offsets[$i][0], $offsets[$i][1]));
            } else {
                $emit("0000000000 00000 f\r\n");
            }
        }
        $trailerParts = ["/Size {$size}"];
        foreach (['Root', 'Info', 'ID'] as $key) {
            $node = $this->dictGet($this->trailer, $key);
            if ($node !== null) {
                $trailerParts[] = '/' . $key . ' ' . $this->trailerText($node);
            }
        }
        $emit("trailer\n<< " . implode(' ', $trailerParts) . " >>\nstartxref\n{$xrefPos}\n%%EOF\n");
        fclose($out);

        return ['objects' => $written, 'containers_removed' => $skipped, 'source_xref' => $this->xrefKind, 'object_streams' => $this->usesObjectStreams];
    }
}

/**
 * Normalise $inPath into a new temp file FPDI can read. Tries the built-in
 * lossless rewriter first, then qpdf (if installed), then — only when
 * PDF_GHOSTSCRIPT_NORMALIZE=true — Ghostscript (re-distils: may change fonts,
 * drop form fields; therefore opt-in). Returns the temp path.
 */
function fh_normalize_pdf(string $inPath): string
{
    $out = fh_temp_path('normalized', 'pdf');
    register_shutdown_function(static function () use ($out) {
        if (is_file($out)) {
            @unlink($out);
        }
    });
    $errors = [];

    try {
        FhPdfStructure::fromFile($inPath)->writeClassic($out);
        if (fh_pdf_fpdi_readable($out)) {
            return $out;
        }
        $errors[] = 'builtin: output not readable';
    } catch (Throwable $e) {
        $errors[] = 'builtin: ' . $e->getMessage();
    }

    $qpdf = fh_qpdf_path();
    if ($qpdf !== '') {
        try {
            $run = fh_run_process([$qpdf, '--object-streams=disable', '--no-original-object-ids', $inPath, $out], fh_env_int('GHOSTSCRIPT_TIMEOUT_SECONDS', 60));
            $code = $run['timed_out'] ? -1 : (int)$run['exit'];
        } catch (Throwable $e) {
            $code = -1;
        }
        // qpdf exit code 3 = success with warnings (repaired file)
        if (($code === 0 || $code === 3) && is_file($out) && fh_pdf_fpdi_readable($out)) {
            return $out;
        }
        $errors[] = 'qpdf: exit ' . $code;
    }

    if (fh_env_bool('PDF_GHOSTSCRIPT_NORMALIZE', false)) {
        $gs = fh_ghostscript_path();
        if ($gs !== '') {
            try {
                fh_ghostscript_run(['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.4',
                    '-dPDFSETTINGS=/prepress', '-dDetectDuplicateImages=false', '-dAutoFilterColorImages=false',
                    '-dColorImageFilter=/FlateEncode', '-sOutputFile=' . $out, $inPath], 'normalise failed', ['outputs' => [$out]]);
                $code = 0;
            } catch (FhApiError $e) {
                throw $e; // busy / timeout: report it, do not hide it as "damaged PDF"
            } catch (Throwable $e) {
                $code = 1;
            }
            if ($code === 0 && is_file($out) && fh_pdf_fpdi_readable($out)) {
                return $out;
            }
            $errors[] = 'ghostscript: exit ' . $code;
        }
    }

    error_log('[fileaholic] PDF normalisation failed: ' . implode('; ', $errors));
    throw new FhUserError('The PDF could not be read. It may be damaged or use unsupported features.');
}

function fh_pdf_fpdi_readable(string $path): bool
{
    try {
        $probe = new \setasign\Fpdi\Fpdi();
        $count = $probe->setSourceFile($path);
        if ($count < 1) {
            return false;
        }
        // Import first page to make sure the page tree resolves.
        $probe->importPage(1);
        return true;
    } catch (Throwable $e) {
        return false;
    }
}

/**
 * Drop-in replacement for $fpdi->setSourceFile($path) that transparently
 * normalises modern PDFs (xref streams / object streams / damaged xref) first.
 */
function fh_fpdi_set_source($pdf, string $path): int
{
    $needs = false;
    try {
        $info = FhPdfStructure::inspectFile($path);
        if ($info['encrypted']) {
            throw new FhUserError('This PDF is password-protected. Please unlock it first.');
        }
        $needs = $info['needs_normalization'] || $info['xref'] === 'reconstructed';
    } catch (FhPdfException $e) {
        $needs = true;
    }

    if (!$needs) {
        try {
            return $pdf->setSourceFile($path);
        } catch (\setasign\Fpdi\PdfParser\CrossReference\CrossReferenceException $e) {
            if ($e->getCode() === \setasign\Fpdi\PdfParser\CrossReference\CrossReferenceException::ENCRYPTED) {
                throw new FhUserError('This PDF is password-protected. Please unlock it first.');
            }
        } catch (\setasign\Fpdi\PdfParser\PdfParserException $e) {
            // fall through to normalisation
        }
    }
    return $pdf->setSourceFile(fh_normalize_pdf($path));
}
