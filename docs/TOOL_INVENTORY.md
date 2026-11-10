# Tool Inventory (reconciled, Task 0.6)

Sources compared:
- **UI:** the 31 tool cards in `frontend/src/App.jsx`
- **Endpoints:** `backend/api/*.php`
- **Seed:** the job slugs passed to `createProcessingJob()` and the rows in
  `backend/database/seed_tools.sql`
- **DB:** the `tools` table after `bin/migrate.php`

## Why the counts differed (31 vs 30)

No tool was omitted, removed or duplicated. The audit counted **31 UI tools**.
The Task 0.5 seed had **30 slugs**, because:

1. Three tool pairs shared one slug, so history showed the wrong tool name:
   - *Add Image to PDF* and *JPG to PDF* both recorded `image-to-pdf`.
   - *PDF to JPG* and *PDF to PNG* both recorded `pdf-to-image`.
2. `crop` has an endpoint and a slug but no UI card.

That gives 31 UI tools, minus 2 shared slugs, plus crop: 30.

**Fix (Task 0.6):** JPG to PDF, PDF to JPG and PDF to PNG now use their own slugs
(`jpg-to-pdf`, `pdf-to-jpg`, `pdf-to-png`). `pdf-to-image` stays as a legacy row
because existing history references it. The seed now has 33 rows: 31 UI tools,
plus crop, plus 1 legacy. Existing installations receive the 3 new rows from
`bin/migrate.php` (INSERT IGNORE; existing rows are never modified).

## Inventory

Engine values:
- **FPDI:** pages are imported through the PDF normaliser (Task 0.5).
- **GS:** needs Ghostscript.
- **ConvertAPI:** needs `CONVERT_API_SECRET`.
- **Client:** processed in the browser.

| # | UI tool | Endpoint | Job slug | Engine | Output (download name) | Status (Task 0.6) |
|---|---|---|---|---|---|---|
| 1 | Edit PDF | client-side editor → `save_edited_pdf.php` | `edit_pdf` | Client (pdf-lib, fabric) | PDF (original name) | Save path tested; in-browser editor not re-tested |
| 2 | Edit PDF Text | `edit_pdf_text.php` | `edit-pdf-text` | FPDI + Unicode text | PDF | Tested incl. Arabic/Latin-ext |
| 3 | Merge PDF | `merge.php` | `merge-pdf` | FPDI | `merged_<ts>.pdf` | Tested |
| 4 | Split PDF | `split.php` | `split-pdf` | FPDI | `split_<ts>.pdf` | Tested |
| 5 | Compress PDF | `compress.php` | `compress-pdf` | GS | `compressed_<name>.pdf` | Blocked (GS) – plumbing tested with stub |
| 6 | PDF Search & Highlight | `search_pdf.php` | `search-pdf` | GS (txtwrite) | JSON results | Blocked (GS) – plumbing tested with stub |
| 7 | PDF to PowerPoint | `pdf_to_powerpoint.php` | `pdf-to-powerpoint` | GS + PhpPresentation | `<name>.pptx` | Blocked (GS) – plumbing tested with stub |
| 8 | PowerPoint to PDF | `powerpoint_to_pdf.php` | `powerpoint-to-pdf` | ConvertAPI | `<name>.pdf` | Blocked (secret) – plumbing tested with mock |
| 9 | Remove Blank Pages | `remove_blank_pages.php` | `remove-blank-pages` | GS + FPDI | `<name>_no_blank.pdf` | Blocked (GS) – plumbing tested with stub |
| 10 | Add Blank Pages | `add_blank_pages.php` | `add-blank-pages` | FPDI | PDF | Tested |
| 11 | Delete PDF Pages | `delete_pages.php` | `delete-pages` | FPDI | PDF | Tested |
| 12 | Watermark PDF | `watermark.php` | `watermark` | FPDI + Unicode text | `<name>_watermarked.pdf` | Tested incl. Arabic/Latin-ext |
| 13 | Protect PDF | `protect.php` | `protect-pdf` | GS | `<name>_protected.pdf` | Blocked (GS) – plumbing tested with stub |
| 14 | Unlock PDF | `unlock.php` | `unlock-pdf` | GS | `<name>_unlocked.pdf` | Blocked (GS) – plumbing tested with stub |
| 15 | PDF to Text | `pdf_to_text.php` | `pdf-to-text` | GS (txtwrite) | `<name>.txt` | Blocked (GS) – plumbing tested with stub |
| 16 | Add Page Numbers | `page_numbers.php` | `page-numbers` | FPDI | PDF | Tested |
| 17 | Organize PDF | `organize.php` | `organize-pdf` | FPDI | PDF | Tested |
| 18 | Resize PDF | `resize.php` | `resize-pdf` | FPDI | PDF | Tested |
| 19 | Edit PDF Metadata | `metadata.php` | `edit-metadata` | FPDI | `<name>_metadata.pdf` | Tested incl. Unicode metadata |
| 20 | Add Image to PDF | `image_to_pdf.php` | `image-to-pdf` | FPDI | PDF | Tested |
| 21 | Sign PDF | `sign.php` | `signature` | FPDI | PDF | Tested |
| 22 | JPG to PDF | `jpg_to_pdf.php` | `jpg-to-pdf` (new) | FPDF | `<first image>.pdf` | Tested |
| 23 | PDF to JPG | `pdf_to_jpg.php` | `pdf-to-jpg` (new) | GS | `<name>_jpg.zip` | Blocked (GS) – plumbing tested with stub |
| 24 | PDF to PNG | `pdf_to_png.php` | `pdf-to-png` (new) | GS | `<name>_png.zip` | Blocked (GS) – plumbing tested with stub |
| 25 | Convert PDF to Grayscale | `pdf_to_grayscale.php` | `pdf-to-grayscale` | GS | `<name>.pdf` | Blocked (GS) – plumbing tested with stub |
| 26 | PDF to Word | `pdf_to_word.php` | `pdf-to-word` | ConvertAPI | `<name>.docx` | Blocked (secret) – plumbing tested with mock |
| 27 | PNG to PDF | `png_to_pdf.php` | `png-to-pdf` | FPDF | `<first image>.pdf` | Tested |
| 28 | Word to PDF | `word_to_pdf.php` | `word-to-pdf` | ConvertAPI | `<name>.pdf` | Blocked (secret) – plumbing tested with mock |
| 29 | Rotate PDF | `rotate.php` | `rotate-pdf` | FPDI | PDF | Tested |
| 30 | Excel to PDF | `excel_to_pdf.php` | `excel-to-pdf` | ConvertAPI | `<name>.pdf` | Blocked (secret) – plumbing tested with mock |
| 31 | PDF to Excel | `pdf_to_excel.php` | `pdf-to-excel` | ConvertAPI | `<name>.xlsx` | Blocked (secret) – plumbing tested with mock |
| – | (no UI) Crop PDF | `crop.php` | `crop` | FPDI | `<name>_cropped.pdf` | Tested via API (not reachable from the UI) |
| – | (no UI) Upload file | `upload_file.php` | – | – | stored PDF | Tested via API (not used by the UI) |

Totals:
- 31 UI tools.
- 16 run fully on this machine and were tested through the API, with the
  outputs verified. For Edit PDF only the backend save path was tested; the
  in-browser editor itself was not re-tested in Task 0.6.
- 10 need Ghostscript; Search & Highlight is one of them. Their PHP plumbing was
  tested with a Ghostscript test stub, but real Ghostscript output is untested.
- 5 need ConvertAPI. Their request/response handling was tested against a local
  mock, but the real service is untested.

Counting note: Edit PDF is client-side and only its save path touches the
backend.
