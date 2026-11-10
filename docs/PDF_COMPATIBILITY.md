# Modern PDF Compatibility (Task 0.5, Phase 4)

## Problem

These tools build their output with FPDI's free parser: merge, split, rotate,
delete pages, organize, add blank pages, page numbers, watermark, resize, crop,
metadata, sign, image-to-PDF and edit-PDF-text. The free parser cannot read:

- **cross-reference streams** (PDF 1.5+, `/Type /XRef`) and **object streams**
  (`/Type /ObjStm`), produced by default by pdf-lib, Microsoft Word, LibreOffice,
  macOS Quartz, Acrobat "optimised" saves and many scanners. FPDI reports
  *"This PDF document probably uses a compression technique which is not supported
  by the free parser"*.
- **hybrid** files (classic table plus `/XRefStm`), where the table hides the
  objects that live in object streams.
- **incremental updates** whose newest section is an xref stream.
- files with **wrong xref offsets** (common after careless editing). FPDI fails;
  viewers silently repair them.

## Options evaluated

| Option | Reliability | Fidelity | Licence / cost | Deployment | Verdict |
|---|---|---|---|---|---|
| FPDI PDF-Parser add-on (setasign) | high | lossless | commercial licence | composer package | good, but needs a purchase decision |
| Ghostscript `pdfwrite` re-distil before FPDI | high | **lossy**: re-encodes fonts/images, may drop form fields, annotations, tags | AGPL (external binary, already used by 10 tools) | binary | rejected as default ("do not silently degrade quality"); available as opt-in fallback |
| qpdf `--object-streams=disable` | very high (also repairs) | lossless structural rewrite | Apache-2.0 | extra binary | good **secondary** normaliser |
| Replace FPDI with another engine (TCPDF+FPDI, mPDF, pdf-lib via Node) | mixed | – | – | large rewrite of 14 tools | out of scope for stabilisation |
| **Built-in PHP structural normaliser** (chosen) | high on tested corpus | **lossless**: objects and stream bytes copied unchanged | project code | none | **primary** |

## Chosen solution

`backend/lib/pdf_normalizer.php`:

1. `fh_fpdi_set_source($pdf, $path)` replaces every `$pdf->setSourceFile($path)`.
   It inspects the file first. Classic PDFs go straight to FPDI with no overhead
   beyond a quick xref scan.
2. Files that use xref streams, object streams or hybrid xrefs, have a damaged
   xref, or that FPDI rejects are rewritten into a temporary PDF with a classic
   xref table:
   - the xref chain is read: tables, xref streams with PNG predictors, `/Prev`
     chains, `/XRefStm` hybrids. If it is unusable, the object map is
     reconstructed by scanning the file.
   - every live object is copied byte-for-byte. Objects inside object streams are
     unpacked. Stream data is copied unchanged (fonts, images and content streams
     are never decoded or re-encoded). Only `/Length` is rewritten to the actual
     length.
   - the container objects (`XRef`, `ObjStm`) are dropped, a classic table is
     written, and `/Root`, `/Info` and `/ID` are preserved.
3. If the built-in rewriter fails or its output is not FPDI-readable, **qpdf** is
   tried (if installed). Then **Ghostscript** is tried, only if
   `PDF_GHOSTSCRIPT_NORMALIZE=true`. Otherwise the user gets a clear error:
   *"The PDF could not be read. It may be damaged or use unsupported features."*
4. Encrypted PDFs are detected and refused with *"This PDF is password-protected.
   Please unlock it first."*
5. The temporary normalised file is deleted at the end of the request.

The same structural parser powers upload validation, so arbitrary content with
a `%PDF` header is rejected before any tool runs.

## Verification (2026-11-10)

Fixture corpus: Chrome 156 `--print-to-pdf` output (Unicode, links, SVG, tables);
pdf-lib with object streams (embedded JPEG/PNG, AcroForm field, metadata,
landscape and rotated pages); Chrome output re-saved with object streams; an
xref stream with PNG predictor 12 and an indirect `/Length` stored inside an
object stream; hybrid files (free-entry and sparse variants); a classic file
with an incremental xref-stream update; a classic file with every xref offset
wrong; FPDF-generated classic files (1–400 pages); corrupt, truncated, empty,
fake and polyglot files.

- **Lossless check** (independent parsers): for 17 valid PDFs, pdf-lib compared
  every indirect object of the original with the normalised file: **0 missing,
  0 changed**. pdf.js gave identical page count, page boxes, rotation, extracted
  text, annotations (links, form fields) and metadata.
- **Direct FPDI** failed on 9 of the valid files. **Via the wrapper**, all 18
  valid files load and every page imports.
- **Through the HTTP API**, every FPDI tool succeeded on modern inputs, and outputs
  were checked with pdf.js (page counts, text, page size for resize, title for
  metadata).
- Invalid inputs (corrupt, truncated, empty, plain text, `%PDF` + PHP/HTML
  payloads) are rejected at upload with 400 and a clean message.
- Performance: normalising a 47 KB Chrome file takes about 50 ms. A 400-page
  classic file (no normalisation needed) is inspected in about 1.3 s, including FPDI.

## Unicode text (Task 0.6)

Watermark and Edit PDF Text used FPDF core fonts (single-byte cp1252), so
accented text became mojibake and Arabic became `?`. They now use
`FhUnicodePdf` (`backend/lib/unicode_text.php`): FPDI on tFPDF with embedded,
subset TrueType fonts.
- Liberation Sans covers Latin-1 and Latin Extended-A: English, French,
  Spanish and most European languages.
- Noto Naskh Arabic covers Arabic, Persian and Urdu letters, shaped into
  contextual presentation forms (lam-alef ligatures included), with
  simplified Unicode bidi.

Verified:
- pdf.js extracts the exact text, with Arabic in logical order.
- Rendered output shows correctly joined Arabic glyphs.
- Edit Metadata now stores UTF-8 correctly. It was double-encoded: "Zoë" →
  "ZoÃ«".

Unicode limits: no CJK, Indic or Thai glyphs; no Arabic bold face (Arabic
falls back to the regular weight); simplified bidi (no explicit embedding
controls).

## Limitations

- **FPDI imports pages as form XObjects.** This is how all these tools already
  worked: page content and appearance are preserved, but interactive form
  fields, link annotations, bookmarks/outlines and tagged structure of the
  *source* are not carried into the *output* by FPDI tools. This is unchanged
  by Task 0.5. The normaliser itself is lossless, and the loss happens in FPDI's
  import model. Fixing it needs an engine that copies whole documents (e.g.
  qpdf/pdf-lib-based page operations) and is a candidate for a later task.
- Encrypted PDFs must be unlocked first (Ghostscript tool).
- Structural streams using filters other than Flate (very rare for xref/object
  streams) are not decoded by the built-in rewriter. qpdf handles them if
  installed.
- Extremely damaged files that no viewer can open are rejected, not repaired.
- The built-in rewriter loads the whole file into memory. That is fine within
  the 50 MB upload limit with `memory_limit=512M`.
- Real-world producer coverage was tested with Chrome and pdf-lib output plus
  hand-built edge cases. Word/Acrobat/LibreOffice/macOS files were not available
  in this environment; they use the same xref-stream/object-stream mechanisms
  covered by the tests.
