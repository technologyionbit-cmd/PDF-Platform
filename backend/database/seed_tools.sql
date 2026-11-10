-- Tool catalogue. Every slug passed to createProcessingJob() must exist and be
-- active, otherwise processing history cannot be recorded.
-- INSERT IGNORE: existing rows (including an admin's is_active choice) are never changed.
--
-- 31 user-facing tools + crop (backend endpoint, no UI card) = 32 active slugs,
-- plus 1 legacy slug (pdf-to-image) = 33 rows. See docs/TOOL_INVENTORY.md.
-- Note: 'image-to-pdf' is the "Add Image to PDF" tool (adds an image page to a PDF).

INSERT IGNORE INTO tools (slug, name, category, is_active) VALUES
('merge-pdf',          'Merge PDF',          'organize', 1),
('split-pdf',          'Split PDF',          'organize', 1),
('organize-pdf',       'Organize PDF',       'organize', 1),
('rotate-pdf',         'Rotate PDF',         'organize', 1),
('delete-pages',       'Delete Pages',       'organize', 1),
('add-blank-pages',    'Add Blank Pages',    'organize', 1),
('remove-blank-pages', 'Remove Blank Pages', 'organize', 1),
('compress-pdf',       'Compress PDF',       'optimize', 1),
('resize-pdf',         'Resize PDF',         'optimize', 1),
('crop',               'Crop PDF',           'edit',     1),
('pdf-to-grayscale',   'PDF to Grayscale',   'optimize', 1),
('edit_pdf',           'Edit PDF',           'edit',     1),
('edit-pdf-text',      'Edit PDF Text',      'edit',     1),
('edit-metadata',      'Edit Metadata',      'edit',     1),
('page-numbers',       'Page Numbers',       'edit',     1),
('watermark',          'Watermark',          'edit',     1),
('signature',          'Sign PDF',           'edit',     1),
('search-pdf',         'Search PDF',         'edit',     1),
('protect-pdf',        'Protect PDF',        'security', 1),
('unlock-pdf',         'Unlock PDF',         'security', 1),
('image-to-pdf',       'Add Image to PDF',   'edit',     1),
('jpg-to-pdf',         'JPG to PDF',         'convert',  1),
('png-to-pdf',         'PNG to PDF',         'convert',  1),
('word-to-pdf',        'Word to PDF',        'convert',  1),
('excel-to-pdf',       'Excel to PDF',       'convert',  1),
('powerpoint-to-pdf',  'PowerPoint to PDF',  'convert',  1),
('pdf-to-jpg',         'PDF to JPG',         'convert',  1),
('pdf-to-png',         'PDF to PNG',         'convert',  1),
-- Legacy slug used by PDF to JPG/PNG before Task 0.6; kept because existing
-- processing_jobs rows reference it (no endpoint creates new jobs with it).
('pdf-to-image',       'PDF to Image',       'convert',  1),
('pdf-to-text',        'PDF to Text',        'convert',  1),
('pdf-to-word',        'PDF to Word',        'convert',  1),
('pdf-to-excel',       'PDF to Excel',       'convert',  1),
('pdf-to-powerpoint',  'PDF to PowerPoint',  'convert',  1);
