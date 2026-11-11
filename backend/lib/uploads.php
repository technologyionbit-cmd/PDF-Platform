<?php
/**
 * Server-side upload validation. Browser-supplied MIME types are never trusted:
 * every file is checked by extension allow-list, size, magic bytes / content
 * sniffing (finfo) and a format-specific integrity check.
 */

const FH_UPLOAD_KINDS = [
    'pdf' => ['ext' => ['pdf'], 'mime' => ['application/pdf'], 'max_env' => 'MAX_UPLOAD_MB_PDF', 'max_default' => 50],
    'image' => ['ext' => ['jpg', 'jpeg', 'png'], 'mime' => ['image/jpeg', 'image/png'], 'max_env' => 'MAX_UPLOAD_MB_IMAGE', 'max_default' => 20],
    'png' => ['ext' => ['png'], 'mime' => ['image/png'], 'max_env' => 'MAX_UPLOAD_MB_IMAGE', 'max_default' => 20],
    'word' => ['ext' => ['doc', 'docx'], 'mime' => [], 'max_env' => 'MAX_UPLOAD_MB_OFFICE', 'max_default' => 50],
    'excel' => ['ext' => ['xls', 'xlsx', 'csv'], 'mime' => [], 'max_env' => 'MAX_UPLOAD_MB_OFFICE', 'max_default' => 50],
    'powerpoint' => ['ext' => ['pptx'], 'mime' => [], 'max_env' => 'MAX_UPLOAD_MB_OFFICE', 'max_default' => 50],
];

function fh_upload_error_message(int $code): string
{
    switch ($code) {
        case UPLOAD_ERR_INI_SIZE:
        case UPLOAD_ERR_FORM_SIZE:
            return 'The uploaded file is larger than the server allows.';
        case UPLOAD_ERR_PARTIAL:
            return 'The file was only partially uploaded. Please try again.';
        case UPLOAD_ERR_NO_FILE:
            return 'No file was uploaded.';
        default:
            return 'The file could not be uploaded.';
    }
}

/**
 * Validate a single uploaded file. Throws FhUserError with a user-facing
 * message on failure. Returns ['tmp' => path, 'name' => safe original name, 'ext', 'mime', 'size'].
 */
function fh_validate_uploaded_file(array $file, string $kind): array
{
    if (!isset(FH_UPLOAD_KINDS[$kind])) {
        throw new InvalidArgumentException('Unknown upload kind.');
    }
    $rule = FH_UPLOAD_KINDS[$kind];
    $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        throw new FhUserError(fh_upload_error_message($error));
    }
    $tmp = (string)($file['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) {
        throw new FhUserError('Invalid upload.');
    }
    $name = fh_sanitize_filename((string)($file['name'] ?? ''), 'upload');
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if (!in_array($ext, $rule['ext'], true)) {
        throw new FhUserError('Unsupported file type. Allowed: ' . implode(', ', $rule['ext']) . '.');
    }
    $size = (int)@filesize($tmp);
    if ($size <= 0) {
        throw new FhUserError('The uploaded file is empty.');
    }
    $maxMb = max(1, fh_env_int($rule['max_env'], $rule['max_default']));
    if ($size > $maxMb * 1024 * 1024) {
        throw new FhApiError('upload_too_large', ['mb' => $maxMb]);
    }

    $mime = fh_sniff_mime($tmp);

    switch ($kind) {
        case 'pdf':
            fh_assert_pdf($tmp, $mime);
            $mime = 'application/pdf';
            break;
        case 'image':
        case 'png':
            $mime = fh_assert_image($tmp, $ext, $kind === 'png' ? ['image/png'] : $rule['mime']);
            break;
        case 'word':
        case 'excel':
        case 'powerpoint':
            fh_assert_office($tmp, $ext, $kind);
            break;
    }

    return ['tmp' => $tmp, 'name' => $name, 'ext' => $ext, 'mime' => $mime, 'size' => $size];
}

function fh_sniff_mime(string $path): string
{
    if (!function_exists('finfo_open')) {
        throw new RuntimeException('The PHP fileinfo extension is required.');
    }
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mime = $finfo ? (string)finfo_file($finfo, $path) : '';
    return strtolower($mime);
}

/** PDF: magic header, trailer markers and a structural parse of the xref / catalog. */
function fh_assert_pdf(string $path, string $sniffedMime): void
{
    $fh = fopen($path, 'rb');
    if (!$fh) {
        throw new FhUserError('The uploaded file could not be read.');
    }
    $head = fread($fh, 1024) ?: '';
    $size = fstat($fh)['size'] ?? 0;
    fseek($fh, max(0, $size - 2048));
    $tail = fread($fh, 2048) ?: '';
    fclose($fh);

    $headerPos = strpos($head, '%PDF-');
    if ($headerPos === false || !preg_match('/%PDF-[12]\.\d/', substr($head, $headerPos, 8))) {
        throw new FhUserError('The file is not a valid PDF document.');
    }
    if ($sniffedMime !== 'application/pdf' && $headerPos !== 0) {
        throw new FhUserError('The file is not a valid PDF document.');
    }
    if (strpos($tail, '%%EOF') === false || strpos($tail, 'startxref') === false) {
        throw new FhUserError('The PDF appears to be incomplete or damaged.');
    }
    try {
        $info = FhPdfStructure::inspectFile($path);
    } catch (FhPdfException $e) {
        throw new FhUserError('The PDF appears to be damaged and cannot be processed.');
    }
    // Encrypted PDFs (needed by the Unlock tool) cannot be page-counted without the password.
    if (!$info['encrypted'] && $info['pages'] < 1) {
        throw new FhUserError('The PDF does not contain any pages.');
    }
}

/** Images: real decoded type must match the extension; guard against pixel bombs. */
function fh_assert_image(string $path, string $ext, array $allowedMimes): string
{
    $info = @getimagesize($path);
    if ($info === false) {
        throw new FhUserError('The file is not a valid image.');
    }
    $map = [IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_PNG => 'image/png'];
    $mime = $map[$info[2]] ?? '';
    if ($mime === '' || !in_array($mime, $allowedMimes, true)) {
        throw new FhUserError('Unsupported image format.');
    }
    $expectedExt = $mime === 'image/png' ? ['png'] : ['jpg', 'jpeg'];
    if (!in_array($ext, $expectedExt, true)) {
        throw new FhUserError('The image content does not match its file extension.');
    }
    $maxPixels = fh_env_int('MAX_IMAGE_MEGAPIXELS', 60) * 1000000;
    if ($info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > $maxPixels) {
        throw new FhUserError('The image dimensions are too large.');
    }
    return $mime;
}

/** Office documents: OOXML must be a ZIP with the expected parts; legacy formats must be OLE2. */
function fh_assert_office(string $path, string $ext, string $kind): void
{
    $head = (string)file_get_contents($path, false, null, 0, 8);
    if (in_array($ext, ['docx', 'xlsx', 'pptx'], true)) {
        if (strncmp($head, "PK\x03\x04", 4) !== 0) {
            throw new FhUserError('The document is not a valid ' . strtoupper($ext) . ' file.');
        }
        if (!class_exists('ZipArchive')) {
            return; // Converter will fail cleanly later; magic bytes already matched.
        }
        $zip = new ZipArchive();
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            throw new FhUserError('The document is damaged.');
        }
        $part = ['docx' => 'word/document.xml', 'xlsx' => 'xl/workbook.xml', 'pptx' => 'ppt/presentation.xml'][$ext];
        $ok = $zip->locateName('[Content_Types].xml') !== false && $zip->locateName($part) !== false;
        $zip->close();
        if (!$ok) {
            throw new FhUserError('The document is not a valid ' . strtoupper($ext) . ' file.');
        }
        return;
    }
    if (in_array($ext, ['doc', 'xls'], true)) {
        if ($head !== "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1") {
            throw new FhUserError('The document is not a valid ' . strtoupper($ext) . ' file.');
        }
        return;
    }
    if ($ext === 'csv') {
        $sample = (string)file_get_contents($path, false, null, 0, 65536);
        if (strpos($sample, "\0") !== false || !mb_check_encoding($sample, 'UTF-8') && !mb_check_encoding($sample, 'Windows-1252')) {
            throw new FhUserError('The CSV file must be plain text.');
        }
        return;
    }
    throw new FhUserError('Unsupported document type.');
}

/**
 * Validate every uploaded file present in the given fields before an endpoint
 * does any work. $rules maps field name => kind. Fields that are absent are
 * ignored (each endpoint still enforces which fields are required).
 * On failure responds with HTTP 400 JSON and exits.
 */
function fh_validate_uploads(array $rules): void
{
    if (empty($_FILES) && strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? '')) === 'POST'
        && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST)) {
        fh_api_error('upload_too_large_server');
    }
    $maxFiles = fh_env_int('MAX_FILES_PER_REQUEST', 20);
    try {
        foreach ($rules as $field => $kind) {
            if (!isset($_FILES[$field])) {
                continue;
            }
            $entry = $_FILES[$field];
            if (is_array($entry['name'])) {
                $count = count($entry['name']);
                if ($count > $maxFiles) {
                    throw new FhApiError('too_many_files', ['max' => $maxFiles]);
                }
                for ($i = 0; $i < $count; $i++) {
                    if ((int)$entry['error'][$i] === UPLOAD_ERR_NO_FILE) {
                        continue;
                    }
                    fh_validate_uploaded_file([
                        'name' => $entry['name'][$i],
                        'tmp_name' => $entry['tmp_name'][$i],
                        'error' => $entry['error'][$i],
                        'size' => $entry['size'][$i],
                    ], $kind);
                }
            } else {
                if ((int)$entry['error'] === UPLOAD_ERR_NO_FILE) {
                    continue;
                }
                fh_validate_uploaded_file($entry, $kind);
            }
        }
    } catch (FhApiError $e) {
        fh_api_error($e->errorCode, $e->params, $e->status, $e->getMessage());
    } catch (FhUserError $e) {
        fh_json_exit(false, $e->getMessage(), null, 400);
    }
}
