/*
 * Fileaholic tool registry – the single source of truth for every tool in the UI
 * (home page, tool gallery, navigation, tool pages, dashboard history).
 *
 * Each tool:
 *   id          route slug: /tools/<id>
 *   jobSlug     slug the backend records in processing history (tools.slug)
 *   name, short (card text), description (tool page)
 *   category    see CATEGORIES
 *   endpoint    backend/api/<endpoint> (POST multipart)
 *   engine      'standard'    – runs with the bundled PHP libraries
 *               'ghostscript' – needs Ghostscript on the server
 *               'convertapi'  – needs CONVERT_API_SECRET (external conversion service)
 *               'browser'     – processed in the browser
 *   mode        'process' (upload → result file), 'search' (results view),
 *               'editor' (in-browser editor), 'text-editor' (Edit PDF Text)
 *   inputs      file slots: { id, field, kind, multiple, min, reorder, label }
 *   options     key of the settings panel (components/tools/options) or null
 *   defaults    initial option values
 *   validate    (ctx) => error string | null   ctx = { files, options, info }
 *   append      (formData, ctx) => void         adds non-file fields
 *   output      label of the result type
 *
 * Field names, endpoints and accepted values match the backend exactly; do not
 * add options the backend does not support.
 */
import { parsePageList, parsePageOrder } from '../utils/pages';

export const CATEGORIES = [
  { id: 'organize', name: 'Organize PDF', blurb: 'Combine, split and arrange pages.' },
  { id: 'optimize', name: 'Optimize PDF', blurb: 'Shrink, resize and clean up documents.' },
  { id: 'convert-to', name: 'Convert to PDF', blurb: 'Turn images and Office files into PDF.' },
  { id: 'convert-from', name: 'Convert from PDF', blurb: 'Export PDF to Office, images and text.' },
  { id: 'edit', name: 'Edit PDF', blurb: 'Change text, add marks and details.' },
  { id: 'security', name: 'PDF Security', blurb: 'Protect, unlock and sign.' },
];

const pdf1 = (label = 'PDF file') => [{ id: 'file', field: 'file', kind: 'pdf', multiple: false, min: 1, label }];

const requireOnePdf = (message) => ({ files }) => ((files.file || []).length !== 1 ? message : null);

/**
 * PDF to Excel: why a file cannot be converted, or null. `info` is getPdfInfo()'s result ({} while
 * unknown). English messages match the backend's and are translated through the msg: entries.
 * A pdf.js timeout is not proof of a bad file, so that case is left to the server.
 */
function pdfToExcelFileProblem(file, info) {
  if (file.size === 0) return 'The uploaded file is empty.';
  if (info.encrypted || info.ownerPasswordProtected) return 'This PDF is password-protected. Please unlock it first.';
  if (info.error && !info.timedOut) return 'The PDF could not be read. It may be damaged, encrypted or use unsupported features.';
  return null;
}

/**
 * Add Image to PDF: a password-protected PDF (user or owner password) cannot have its pages
 * imported. `info` is getPdfInfo()'s result ({} while unknown); the message matches the backend's.
 */
function addImagePdfPasswordProblem(info) {
  return info.encrypted || info.ownerPasswordProtected ? 'This PDF is password-protected. Please unlock it first.' : null;
}

/**
 * Unlock PDF: a PDF without any password protection has nothing to unlock. Only a successful
 * read can prove that; while getPdfInfo() is pending ({}) or failed, the server decides.
 */
function unlockPdfNotEncryptedProblem(info) {
  const readable = info.pageCount > 0;
  return readable && !info.encrypted && !info.ownerPasswordProtected
    ? 'This PDF is not password-protected, so there is nothing to unlock.'
    : null;
}

/**
 * PDF to Grayscale: a password-protected PDF (user or owner password) is not converted.
 * `info` is getPdfInfo()'s result ({} while unknown); the message matches the backend's.
 */
function grayscalePdfPasswordProblem(info) {
  return info.encrypted || info.ownerPasswordProtected ? 'This PDF is password-protected. Please unlock it first.' : null;
}

export const TOOLS = [
  // ---------------------------------------------------------------- Organize
  {
    id: 'merge-pdf', jobSlug: 'merge-pdf', name: 'Merge PDF', category: 'organize', popular: true,
    short: 'Combine several PDFs into one document.',
    description: 'Combine several PDF files into a single document, in the order you choose.',
    endpoint: 'merge.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: [{ id: 'files', field: 'files[]', kind: 'pdf', multiple: true, min: 2, reorder: true, label: 'PDF files' }],
    options: 'merge', action: 'Merge PDF', processing: 'Merging your PDFs',
    validate: ({ files }) => ((files.files || []).length < 2 ? 'Please select at least 2 PDF files to merge.' : null),
    keywords: 'combine join append',
  },
  {
    id: 'split-pdf', jobSlug: 'split-pdf', name: 'Split PDF', category: 'organize', popular: true,
    short: 'Extract a range of pages into a new PDF.',
    description: 'Pull a range of pages out of a PDF and save them as a new document.',
    endpoint: 'split.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'split', defaults: { startPage: 1, endPage: 1 },
    action: 'Split PDF', processing: 'Splitting your PDF',
    validate: ({ files, options, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to split.';
      const s = Number(options.startPage); const e = Number(options.endPage); const total = info.pageCount || 0;
      if (!Number.isInteger(s) || s < 1) return 'Start page must be at least 1.';
      if (!Number.isInteger(e) || e < s) return 'End page must be greater than or equal to start page.';
      if (total > 0 && s > total) return `Start page cannot exceed ${total}.`;
      if (total > 0 && e > total) return `End page cannot exceed ${total}.`;
      return null;
    },
    append: (fd, { options }) => { fd.append('start_page', String(options.startPage)); fd.append('end_page', String(options.endPage)); },
    keywords: 'extract separate range',
  },
  {
    id: 'organize-pdf', jobSlug: 'organize-pdf', name: 'Organize PDF', category: 'organize',
    short: 'Drag pages into a new order.',
    description: 'Rearrange the pages of a PDF by dragging them into the order you want.',
    endpoint: 'organize.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'organize', defaults: { pageOrder: '' },
    action: 'Save new order', processing: 'Reordering your pages',
    validate: ({ files, options, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file.';
      const r = parsePageOrder(options.pageOrder);
      if (r.error) return r.error;
      const total = info.pageCount || 0;
      if (total > 0) {
        if (r.order.length !== total || new Set(r.order).size !== total || r.order.some((p) => p < 1 || p > total)) {
          return `Page order must contain every page exactly once. The PDF has ${total} pages.`;
        }
      }
      return null;
    },
    append: (fd, { options }) => fd.append('page_order', String(options.pageOrder).trim()),
    keywords: 'reorder arrange sort pages',
  },
  {
    id: 'rotate-pdf', jobSlug: 'rotate-pdf', name: 'Rotate PDF', category: 'organize',
    short: 'Turn every page by 90°, 180° or 270°.',
    description: 'Rotate every page of a PDF clockwise by 90°, 180° or 270°.',
    endpoint: 'rotate.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'rotate', defaults: { rotation: 90 },
    action: 'Rotate PDF', processing: 'Rotating your pages',
    validate: requireOnePdf('Please select exactly 1 PDF file to rotate.'),
    append: (fd, { options }) => fd.append('rotation', String(options.rotation)),
    keywords: 'turn orientation landscape portrait',
  },
  {
    id: 'delete-pages', jobSlug: 'delete-pages', name: 'Delete PDF Pages', category: 'organize',
    short: 'Remove the pages you don’t need.',
    description: 'Select pages to remove and download a cleaner PDF.',
    endpoint: 'delete_pages.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'deletePages', defaults: { pages: '' },
    action: 'Delete pages', processing: 'Removing the selected pages',
    validate: ({ files, options, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to delete pages.';
      const total = info.pageCount || 0;
      const r = parsePageList(options.pages, total);
      if (r.error) return r.error === 'Please enter the page numbers.' ? 'Please enter the page numbers you want to delete.' : r.error;
      if (total > 0 && r.pages.length >= total) return 'You cannot delete all pages from the PDF.';
      return null;
    },
    append: (fd, { options, info }) => fd.append('pages', parsePageList(options.pages, info.pageCount || 0).pages.join(',')),
    keywords: 'remove pages',
  },
  {
    id: 'add-blank-pages', jobSlug: 'add-blank-pages', name: 'Add Blank Pages', category: 'organize',
    short: 'Insert empty pages where you need them.',
    description: 'Insert one or more blank pages before or after a page, or at the end.',
    endpoint: 'add_blank_pages.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'addBlank', defaults: { placement: 'before', position: 1, count: 1 },
    action: 'Add blank pages', processing: 'Adding blank pages',
    validate: ({ files, options, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to add blank pages.';
      const c = Number(options.count);
      if (!Number.isInteger(c) || c < 1 || c > 50) return 'Blank page count must be between 1 and 50.';
      if (options.placement !== 'end') {
        const p = Number(options.position);
        if (!Number.isInteger(p) || p < 1) return 'Please enter a valid page number.';
        if (info.pageCount && p > info.pageCount) return `Page number cannot exceed ${info.pageCount}.`;
      }
      return null;
    },
    append: (fd, { options }) => {
      fd.append('placement', options.placement);
      fd.append('blank_page_count', String(options.count));
      if (options.placement !== 'end') fd.append('position_page', String(options.position));
    },
    keywords: 'insert empty page',
  },

  // ---------------------------------------------------------------- Optimize
  {
    id: 'compress-pdf', jobSlug: 'compress-pdf', name: 'Compress PDF', category: 'optimize', popular: true,
    short: 'Make a PDF smaller for email and upload.',
    description: 'Reduce the file size of a PDF while keeping it readable on screen.',
    endpoint: 'compress.php', engine: 'ghostscript', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'compress', action: 'Compress PDF', processing: 'Compressing your PDF',
    validate: requireOnePdf('Please select exactly 1 PDF file to compress.'),
    showSizeChange: true,
    keywords: 'reduce shrink size smaller optimize',
  },
  {
    id: 'resize-pdf', jobSlug: 'resize-pdf', name: 'Resize PDF', category: 'optimize',
    short: 'Fit every page to A4 or Letter.',
    description: 'Fit every page of a PDF to A4 or Letter (orientation is kept), or rebuild it at its original size.',
    endpoint: 'resize.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'resize', defaults: { resizeMode: 'a4' },
    action: 'Resize PDF', processing: 'Resizing your pages',
    validate: requireOnePdf('Please select exactly 1 PDF file.'),
    append: (fd, { options }) => fd.append('resize_mode', options.resizeMode),
    keywords: 'page size a4 letter scale',
  },
  {
    id: 'remove-blank-pages', jobSlug: 'remove-blank-pages', name: 'Remove Blank Pages', category: 'optimize',
    short: 'Drop empty pages automatically.',
    description: 'Find pages that are visually empty and remove them, keeping every page with content.',
    endpoint: 'remove_blank_pages.php', engine: 'ghostscript', browserFallback: 'remove-blank', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: null, action: 'Remove blank pages', processing: 'Checking your pages for blank ones',
    validate: requireOnePdf('Please select exactly 1 PDF file to remove blank pages.'),
    keywords: 'empty clean scan',
  },
  {
    id: 'pdf-to-grayscale', jobSlug: 'pdf-to-grayscale', name: 'Convert PDF to Grayscale', category: 'optimize',
    short: 'Turn colour pages into grayscale.',
    description: 'Convert every colour page into grayscale, ready for black-and-white printing.',
    endpoint: 'pdf_to_grayscale.php', engine: 'ghostscript', mode: 'process', output: 'PDF',
    inputs: pdf1().map((slot) => ({
      ...slot,
      // Checked when the file is chosen, before it is added (UploadZone).
      screen: async (file) => {
        const { getPdfInfo } = await import('../services/pdf');
        return grayscalePdfPasswordProblem(await getPdfInfo(file));
      },
    })),
    options: null, action: 'Convert to grayscale', processing: 'Converting to grayscale',
    // Checked again before converting (covers Replace and restored files); the server checks again.
    validate: ({ files, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file.';
      return grayscalePdfPasswordProblem(info);
    },
    keywords: 'black white monochrome print',
  },

  // ---------------------------------------------------------------- Convert to PDF
  {
    id: 'jpg-to-pdf', jobSlug: 'jpg-to-pdf', name: 'JPG to PDF', category: 'convert-to', popular: true,
    short: 'Turn photos and scans into one PDF.',
    description: 'Combine JPG or PNG images into a single PDF, one image per page, in your order.',
    endpoint: 'jpg_to_pdf.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: [{ id: 'files', field: 'files[]', kind: 'image', multiple: true, min: 1, reorder: true, label: 'Images' }],
    options: null, action: 'Convert to PDF', processing: 'Building your PDF',
    validate: ({ files }) => ((files.files || []).length === 0 ? 'Please select at least one JPG or PNG image.' : null),
    keywords: 'image photo jpeg picture scan',
  },
  {
    id: 'png-to-pdf', jobSlug: 'png-to-pdf', name: 'PNG to PDF', category: 'convert-to',
    short: 'Combine PNG images into a PDF.',
    description: 'Combine PNG images into a single PDF, one image per page, in your order.',
    endpoint: 'png_to_pdf.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: [{ id: 'files', field: 'files[]', kind: 'png', multiple: true, min: 1, reorder: true, label: 'PNG images' }],
    options: null, action: 'Convert to PDF', processing: 'Building your PDF',
    validate: ({ files }) => ((files.files || []).length === 0 ? 'Please select at least one PNG image.' : null),
    keywords: 'image screenshot',
  },
  {
    id: 'word-to-pdf', jobSlug: 'word-to-pdf', name: 'Word to PDF', category: 'convert-to',
    short: 'Convert DOC and DOCX files to PDF.',
    description: 'Convert a Word document (.doc or .docx) into a PDF that looks the same everywhere.',
    endpoint: 'word_to_pdf.php', engine: 'convertapi', mode: 'process', output: 'PDF',
    inputs: [{ id: 'file', field: 'file', kind: 'word', multiple: false, min: 1, label: 'Word document' }],
    options: null, action: 'Convert to PDF', processing: 'Converting your document',
    validate: ({ files }) => ((files.file || []).length !== 1 ? 'Please select 1 Word document (.doc or .docx).' : null),
    keywords: 'doc docx office',
  },
  {
    id: 'powerpoint-to-pdf', jobSlug: 'powerpoint-to-pdf', name: 'PowerPoint to PDF', category: 'convert-to',
    short: 'Convert presentations to PDF.',
    description: 'Convert a PowerPoint presentation (.pptx) into a PDF document.',
    endpoint: 'powerpoint_to_pdf.php', engine: 'convertapi', mode: 'process', output: 'PDF',
    inputs: [{ id: 'file', field: 'file', kind: 'powerpoint', multiple: false, min: 1, label: 'PowerPoint file' }],
    options: null, action: 'Convert to PDF', processing: 'Converting your presentation',
    validate: ({ files }) => ((files.file || []).length !== 1 ? 'Please select exactly 1 PowerPoint (.pptx) file.' : null),
    keywords: 'ppt pptx slides presentation office',
  },
  {
    id: 'excel-to-pdf', jobSlug: 'excel-to-pdf', name: 'Excel to PDF', category: 'convert-to',
    short: 'Convert spreadsheets to PDF.',
    description: 'Convert an Excel workbook (.xls or .xlsx) into a PDF document.',
    endpoint: 'excel_to_pdf.php', engine: 'convertapi', mode: 'process', output: 'PDF',
    inputs: [{ id: 'file', field: 'file', kind: 'excel', multiple: false, min: 1, label: 'Excel workbook' }],
    options: null, action: 'Convert to PDF', processing: 'Converting your workbook',
    validate: ({ files }) => ((files.file || []).length !== 1 ? 'Please select 1 Excel document (.xls or .xlsx).' : null),
    keywords: 'xls xlsx spreadsheet office sheet',
  },

  // ---------------------------------------------------------------- Convert from PDF
  {
    id: 'pdf-to-word', jobSlug: 'pdf-to-word', name: 'PDF to Word', category: 'convert-from', popular: true,
    short: 'Make a PDF editable in Word.',
    description: 'Convert a PDF into an editable Word document (.docx).',
    endpoint: 'pdf_to_word.php', engine: 'convertapi', mode: 'process', output: 'Word (.docx)',
    inputs: pdf1(), options: null, action: 'Convert to Word', processing: 'Converting to Word',
    validate: requireOnePdf('Please select exactly 1 PDF file.'),
    keywords: 'docx doc editable office',
  },
  {
    id: 'pdf-to-excel', jobSlug: 'pdf-to-excel', name: 'PDF to Excel', category: 'convert-from',
    short: 'Pull tables into a spreadsheet.',
    description: 'Extract the tables in a PDF into an editable Excel workbook (.xlsx).',
    endpoint: 'pdf_to_excel.php', engine: 'convertapi', mode: 'process', output: 'Excel (.xlsx)',
    inputs: pdf1().map((slot) => ({
      ...slot,
      rejectExtra: true,
      // Checked when the file is chosen, before it is added (UploadZone): bad files never reach the list.
      screen: async (file) => {
        if (file.size === 0) return pdfToExcelFileProblem(file, {});
        const { getPdfInfo } = await import('../services/pdf');
        return pdfToExcelFileProblem(file, await getPdfInfo(file));
      },
    })),
    options: null, action: 'Convert to Excel', processing: 'Converting to Excel',
    // Checked again before converting (covers every way a file can get here); the server validates again.
    validate: ({ files, info }) => {
      const list = files.file || [];
      if (list.length > 1) return 'Please select only one PDF file.';
      if (list.length !== 1) return 'Please select exactly 1 PDF file.';
      return pdfToExcelFileProblem(list[0], info);
    },
    keywords: 'xlsx spreadsheet table office',
  },
  {
    id: 'pdf-to-powerpoint', jobSlug: 'pdf-to-powerpoint', name: 'PDF to PowerPoint', category: 'convert-from',
    short: 'Turn each page into a slide.',
    description: 'Convert each page of a PDF into a slide in a PowerPoint presentation (.pptx).',
    endpoint: 'pdf_to_powerpoint.php', engine: 'ghostscript', mode: 'process', output: 'PowerPoint (.pptx)',
    inputs: pdf1(), options: null, action: 'Convert to PowerPoint', processing: 'Creating your slides',
    validate: requireOnePdf('Please select exactly 1 PDF file to convert to PowerPoint.'),
    keywords: 'pptx slides presentation office',
  },
  {
    id: 'pdf-to-jpg', jobSlug: 'pdf-to-jpg', name: 'PDF to JPG', category: 'convert-from', popular: true,
    short: 'Save every page as a JPG image.',
    description: 'Save each page of a PDF as a JPG image, delivered together in a ZIP file.',
    endpoint: 'pdf_to_jpg.php', engine: 'ghostscript', browserFallback: 'pdf-to-jpg', mode: 'process', output: 'JPG images (.zip)',
    inputs: pdf1(), options: null, action: 'Convert to JPG', processing: 'Rendering your pages',
    validate: requireOnePdf('Please select exactly 1 PDF file.'),
    keywords: 'image jpeg picture export',
  },
  {
    id: 'pdf-to-png', jobSlug: 'pdf-to-png', name: 'PDF to PNG', category: 'convert-from',
    short: 'Save every page as a PNG image.',
    description: 'Save each page of a PDF as a PNG image, delivered together in a ZIP file.',
    endpoint: 'pdf_to_png.php', engine: 'ghostscript', browserFallback: 'pdf-to-png', mode: 'process', output: 'PNG images (.zip)',
    inputs: pdf1(), options: null, action: 'Convert to PNG', processing: 'Rendering your pages',
    validate: requireOnePdf('Please select exactly 1 PDF file.'),
    keywords: 'image picture export lossless',
  },
  {
    id: 'pdf-to-text', jobSlug: 'pdf-to-text', name: 'PDF to Text', category: 'convert-from',
    short: 'Extract the text into a .txt file.',
    description: 'Extract the selectable text of a PDF into a plain text (.txt) file.',
    endpoint: 'pdf_to_text.php', engine: 'ghostscript', browserFallback: 'pdf-to-text', mode: 'process', output: 'Text (.txt)',
    inputs: pdf1(), options: null, action: 'Extract text', processing: 'Extracting the text',
    validate: requireOnePdf('Please select exactly 1 PDF file.'),
    keywords: 'txt extract copy plain',
  },

  // ---------------------------------------------------------------- Edit
  {
    id: 'edit-pdf', jobSlug: 'edit_pdf', name: 'Edit PDF', category: 'edit',
    short: 'Add text, shapes, images and drawings.',
    description: 'Add text, images, shapes and freehand drawings to your PDF, right in the browser.',
    endpoint: 'save_edited_pdf.php', engine: 'browser', mode: 'editor', output: 'PDF',
    inputs: pdf1(), options: null, action: 'Open editor',
    validate: requireOnePdf('Please select 1 PDF file to edit.'),
    keywords: 'annotate draw shapes write',
  },
  {
    id: 'edit-pdf-text', jobSlug: 'edit-pdf-text', name: 'Edit PDF Text', category: 'edit',
    short: 'Change existing text in place.',
    description: 'Click existing text in your PDF and change it, keeping the page layout.',
    endpoint: 'edit_pdf_text.php', engine: 'standard', mode: 'text-editor', output: 'PDF',
    inputs: pdf1(), options: null, action: 'Open text editor',
    validate: requireOnePdf('Please select 1 PDF file to edit.'),
    keywords: 'modify replace typo correct',
  },
  {
    id: 'watermark-pdf', jobSlug: 'watermark', name: 'Watermark PDF', category: 'edit',
    short: 'Stamp text across every page.',
    description: 'Stamp a text watermark across the centre of every page.',
    endpoint: 'watermark.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'watermark', defaults: { text: '' },
    action: 'Add watermark', processing: 'Adding your watermark',
    validate: ({ files, options }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to watermark.';
      const t = String(options.text || '').trim();
      if (!t) return 'Please enter watermark text.';
      if ([...t].length > 200) return 'Watermark text must be 200 characters or fewer.';
      return null;
    },
    append: (fd, { options }) => fd.append('watermark_text', String(options.text).trim()),
    keywords: 'stamp confidential draft',
  },
  {
    id: 'add-page-numbers', jobSlug: 'page-numbers', name: 'Add Page Numbers', category: 'edit',
    short: 'Number every page automatically.',
    description: 'Add sequential page numbers to the bottom of every page.',
    endpoint: 'page_numbers.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'pageNumbers', defaults: { start: 1, position: 'center', format: 'page', language: '' },
    action: 'Add page numbers', processing: 'Numbering your pages',
    validate: ({ files, options }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file.';
      const s = Number(options.start);
      if (!Number.isInteger(s) || s < 1) return 'Starting number must be at least 1.';
      return null;
    },
    append: (fd, { options }) => {
      fd.append('start_number', String(options.start)); fd.append('position', options.position);
      // T5-14: localised label (format + language; the options panel defaults the language to the UI language)
      fd.append('format', options.format || 'page');
      if (options.language) fd.append('language', options.language);
    },
    keywords: 'pagination footer numbering',
  },
  {
    id: 'add-image-to-pdf', jobSlug: 'image-to-pdf', name: 'Add Image to PDF', category: 'edit',
    short: 'Append an image as a new page.',
    description: 'Add a JPG or PNG image to the end of a PDF as a new A4 page.',
    endpoint: 'image_to_pdf.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: [
      // A password-protected PDF stays in its slot (marked in the file list) rather than being
      // refused on selection: a refusal notice is cleared as soon as the image is added, and an
      // empty slot could only produce the generic "select a PDF and an image" message.
      { id: 'pdf', field: 'pdf_file', kind: 'pdf', multiple: false, min: 1, label: 'PDF file' },
      { id: 'image', field: 'image_file', kind: 'image', multiple: false, min: 1, label: 'Image' },
    ],
    options: null, action: 'Add image', processing: 'Adding your image',
    // The password problem is reported first, whatever was chosen and in which order, so the run
    // never falls back to the generic message for it; the server checks again.
    validate: ({ files, info }) => {
      if ((files.pdf || []).length === 1) {
        const passwordProblem = addImagePdfPasswordProblem(info);
        if (passwordProblem) return passwordProblem;
      }
      if ((files.pdf || []).length !== 1 || (files.image || []).length !== 1) return 'Please select exactly 1 PDF and 1 JPG, JPEG, or PNG image.';
      return null;
    },
    keywords: 'picture photo insert append',
  },
  {
    id: 'edit-metadata', jobSlug: 'edit-metadata', name: 'Edit PDF Metadata', category: 'edit',
    short: 'Set title, author, subject and keywords.',
    description: 'Update the title, author, subject and keywords stored inside a PDF.',
    endpoint: 'metadata.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'metadata', defaults: { title: '', author: '', subject: '', keywords: '' },
    action: 'Save metadata', processing: 'Updating the metadata',
    validate: ({ files, options }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file.';
      if (!['title', 'author', 'subject', 'keywords'].some((k) => String(options[k] || '').trim())) return 'Please provide at least one metadata field.';
      return null;
    },
    append: (fd, { options }) => ['title', 'author', 'subject', 'keywords'].forEach((k) => fd.append(k, options[k] || '')),
    keywords: 'properties title author info',
  },
  {
    id: 'search-pdf', jobSlug: 'search-pdf', name: 'PDF Search', category: 'edit',
    short: 'Find which pages contain a word.',
    description: 'Search the text of a PDF and jump to every page that contains your word or phrase.',
    endpoint: 'search_pdf.php', engine: 'ghostscript', browserFallback: 'search', mode: 'search', output: 'Search results',
    inputs: pdf1(), options: 'search', defaults: { term: '' },
    action: 'Search PDF', processing: 'Searching your PDF',
    validate: ({ files, options }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to search.';
      if (!String(options.term || '').trim()) return 'Please enter a word or phrase to search for.';
      return null;
    },
    append: (fd, { options }) => fd.append('search_term', options.term),
    keywords: 'find locate word highlight',
  },

  // ---------------------------------------------------------------- Security
  {
    id: 'protect-pdf', jobSlug: 'protect-pdf', name: 'Protect PDF', category: 'security',
    short: 'Lock a PDF with a password.',
    description: 'Add a password so only people who know it can open the PDF.',
    endpoint: 'protect.php', engine: 'ghostscript', mode: 'process', output: 'PDF',
    inputs: pdf1(), options: 'protect', defaults: { password: '', confirm: '' },
    action: 'Protect PDF', processing: 'Encrypting your PDF',
    validate: ({ files, options }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to protect.';
      if (!String(options.password || '').trim()) return 'Please enter a password.';
      if (options.password !== options.confirm) return 'Passwords do not match.';
      return null;
    },
    append: (fd, { options }) => fd.append('password', options.password),
    keywords: 'password encrypt secure lock',
  },
  {
    id: 'unlock-pdf', jobSlug: 'unlock-pdf', name: 'Unlock PDF', category: 'security',
    short: 'Remove a password you know.',
    description: 'Remove the password from a PDF you are allowed to open.',
    endpoint: 'unlock.php', engine: 'ghostscript', mode: 'process', output: 'PDF',
    inputs: pdf1().map((slot) => ({
      ...slot,
      // Checked when the file is chosen, before it is added (UploadZone).
      screen: async (file) => {
        const { getPdfInfo } = await import('../services/pdf');
        return unlockPdfNotEncryptedProblem(await getPdfInfo(file));
      },
    })),
    options: 'unlock', defaults: { password: '' },
    action: 'Unlock PDF', processing: 'Unlocking your PDF',
    // Checked again before running (covers Replace and restored files); the server checks again.
    validate: ({ files, options, info }) => {
      if ((files.file || []).length !== 1) return 'Please select exactly 1 PDF file to unlock.';
      const notEncrypted = unlockPdfNotEncryptedProblem(info);
      if (notEncrypted) return notEncrypted;
      if (!String(options.password || '').trim()) return 'Please enter the PDF password.';
      return null;
    },
    append: (fd, { options }) => fd.append('password', options.password),
    keywords: 'decrypt remove password open',
  },
  {
    id: 'sign-pdf', jobSlug: 'signature', name: 'Sign PDF', category: 'security',
    short: 'Place your signature image on a page.',
    description: 'Place an image of your signature on the page and position you choose.',
    endpoint: 'sign.php', engine: 'standard', mode: 'process', output: 'PDF',
    inputs: [
      { id: 'pdf', field: 'pdf_file', kind: 'pdf', multiple: false, min: 1, label: 'PDF file' },
      { id: 'signature', field: 'signature_file', kind: 'image', multiple: false, min: 1, label: 'Signature image' },
    ],
    options: 'sign', defaults: { page: 1, position: 'bottom_right', width: 50 },
    action: 'Sign PDF', processing: 'Placing your signature',
    validate: ({ files, options, info }) => {
      if ((files.pdf || []).length !== 1 || (files.signature || []).length !== 1) return 'Please select exactly 1 PDF and 1 signature image.';
      const page = Number(options.page); const width = Number(options.width);
      if (!Number.isInteger(page) || page < 1 || !(width > 0)) return 'Please enter a valid page number and signature width.';
      if (width > 180) return 'Signature width must be between 1 and 180 mm.';
      if (info.pageCount && page > info.pageCount) return `Page number cannot exceed ${info.pageCount}.`;
      return null;
    },
    append: (fd, { options }) => {
      fd.append('page_number', String(options.page));
      fd.append('position', options.position);
      fd.append('signature_width', String(options.width));
    },
    keywords: 'signature esign autograph',
  },
];

export const TOOL_COUNT = TOOLS.length;
export const TOOLS_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
export const TOOLS_BY_JOB_SLUG = Object.fromEntries(TOOLS.map((t) => [t.jobSlug, t]));
// Legacy history rows recorded before Task 0.6 split the shared slugs.
TOOLS_BY_JOB_SLUG['pdf-to-image'] = TOOLS_BY_ID['pdf-to-jpg'];

export const POPULAR_TOOL_IDS = ['merge-pdf', 'split-pdf', 'compress-pdf', 'pdf-to-word', 'pdf-to-jpg', 'jpg-to-pdf'];

export function getTool(id) {
  return TOOLS_BY_ID[id] || null;
}

export function toolPath(tool) {
  return `/tools/${typeof tool === 'string' ? tool : tool.id}`;
}

export function toolsInCategory(categoryId) {
  return TOOLS.filter((t) => t.category === categoryId);
}

export function categoryName(id) {
  return CATEGORIES.find((c) => c.id === id)?.name || '';
}

/** Case-insensitive search over name, short text and keywords. */
export function searchTools(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return TOOLS;
  const words = q.split(/\s+/);
  return TOOLS.filter((t) => {
    const hay = `${t.name} ${t.short} ${t.keywords || ''} ${categoryName(t.category)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Initial option values for a tool. */
export function toolDefaults(tool) {
  return { ...(tool.defaults || {}) };
}
