// Accepted input kinds. Server-side validation (backend/lib/uploads.php) is authoritative;
// these only give early, friendly feedback and the right file-picker filter.
const has = (name, exts) => exts.some((e) => name.toLowerCase().endsWith(e));

export const FILE_KINDS = {
  pdf: {
    label: 'PDF',
    noun: 'PDF file',
    accept: '.pdf,application/pdf',
    test: (f) => f.type === 'application/pdf' || has(f.name, ['.pdf']),
  },
  image: {
    label: 'JPG or PNG',
    noun: 'JPG or PNG image',
    accept: '.jpg,.jpeg,.png,image/jpeg,image/png',
    test: (f) => f.type === 'image/jpeg' || f.type === 'image/png' || has(f.name, ['.jpg', '.jpeg', '.png']),
  },
  png: {
    label: 'PNG',
    noun: 'PNG image',
    accept: '.png,image/png',
    test: (f) => f.type === 'image/png' || has(f.name, ['.png']),
  },
  word: {
    label: 'Word (.doc, .docx)',
    noun: 'Word document',
    accept: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    test: (f) =>
      f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      f.type === 'application/msword' ||
      has(f.name, ['.doc', '.docx']),
  },
  excel: {
    label: 'Excel (.xls, .xlsx)',
    noun: 'Excel workbook',
    accept: '.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    test: (f) =>
      f.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      f.type === 'application/vnd.ms-excel' ||
      has(f.name, ['.xls', '.xlsx']),
  },
  powerpoint: {
    label: 'PowerPoint (.pptx)',
    noun: 'PowerPoint file',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    test: (f) => f.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' || has(f.name, ['.pptx']),
  },
};

export function fileKind(kind) {
  return FILE_KINDS[kind] || FILE_KINDS.pdf;
}
