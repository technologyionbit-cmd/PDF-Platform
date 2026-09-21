<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only POST requests are allowed.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'pdf-to-powerpoint', 'PDF to PowerPoint');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$temporaryInput = null;
$renderedFiles = [];
$renderedFileGlob = null;
$outputPath = null;

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('PowerPoint conversion is not available.');
    }

    require_once $autoload;

    if (!class_exists('PhpOffice\\PhpPresentation\\PhpPresentation') || !class_exists('ZipArchive')) {
        throw new RuntimeException('PowerPoint conversion is not available.');
    }

    if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])) {
        throw new RuntimeException('Please upload exactly one PDF file.');
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF could not be processed.');
    }

    $uploadedFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (!is_uploaded_file($uploadedFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    if (filesize($uploadedFile) > 25 * 1024 * 1024) {
        throw new RuntimeException('The PDF must not exceed 25 MB.');
    }

    if (file_get_contents($uploadedFile, false, null, 0, 5) !== '%PDF-') {
        throw new RuntimeException('The uploaded file is not a valid PDF.');
    }

    $ghostscript = 'C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe';

    if (!is_file($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/pdf_to_powerpoint_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile, $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded PDF.');
    }

    $maximumPages = 100;
    $renderPattern = $uploadsDirectory . '/pdf_to_powerpoint_render_' . $token . '-%d.jpg';
    $renderedFileGlob = $uploadsDirectory . '/pdf_to_powerpoint_render_' . $token . '-*.jpg';
    $quotedRenderPattern = '"' . str_replace('"', '""', $renderPattern) . '"';
    $command = escapeshellarg($ghostscript) .
        ' -sDEVICE=jpeg -r150 -dJPEGQ=90 -dFirstPage=1 -dLastPage=' . ($maximumPages + 1) .
        ' -dNOPAUSE -dBATCH -dSAFER -sOutputFile=' . $quotedRenderPattern .
        ' ' . escapeshellarg($temporaryInput) . ' 2>&1';

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0) {
        throw new RuntimeException('Ghostscript could not render the uploaded PDF.');
    }

    for ($pageNumber = 1; $pageNumber <= $maximumPages + 1; $pageNumber++) {
        $renderedFile = $uploadsDirectory . '/pdf_to_powerpoint_render_' . $token . '-' . $pageNumber . '.jpg';

        if (!file_exists($renderedFile)) {
            break;
        }

        if (filesize($renderedFile) === 0 || getimagesize($renderedFile) === false) {
            throw new RuntimeException('Ghostscript produced an invalid page image.');
        }

        $renderedFiles[] = $renderedFile;
    }

    if (count($renderedFiles) === 0) {
        throw new RuntimeException('The PDF does not contain any renderable pages.');
    }

    if (count($renderedFiles) > $maximumPages) {
        throw new RuntimeException('The PDF must not contain more than 100 pages.');
    }

    $firstImageSize = getimagesize($renderedFiles[0]);
    $firstImageWidth = (int) $firstImageSize[0];
    $firstImageHeight = (int) $firstImageSize[1];
    $scale = min(960 / $firstImageWidth, 960 / $firstImageHeight);
    $slideWidth = max(1, (int) round($firstImageWidth * $scale));
    $slideHeight = max(1, (int) round($firstImageHeight * $scale));

    $presentation = new \PhpOffice\PhpPresentation\PhpPresentation();
    $presentation->removeSlideByIndex(0);
    $presentation->getLayout()
        ->setCX($slideWidth, \PhpOffice\PhpPresentation\DocumentLayout::UNIT_PIXEL)
        ->setCY($slideHeight, \PhpOffice\PhpPresentation\DocumentLayout::UNIT_PIXEL);

    foreach ($renderedFiles as $renderedFile) {
        $imageSize = getimagesize($renderedFile);
        $imageWidth = (int) $imageSize[0];
        $imageHeight = (int) $imageSize[1];
        $imageScale = min($slideWidth / $imageWidth, $slideHeight / $imageHeight);
        $displayWidth = max(1, (int) round($imageWidth * $imageScale));
        $displayHeight = max(1, (int) round($imageHeight * $imageScale));

        $slide = $presentation->createSlide();
        $drawing = new \PhpOffice\PhpPresentation\Shape\Drawing\File();
        $drawing->setPath($renderedFile)
            ->setOffsetX((int) round(($slideWidth - $displayWidth) / 2))
            ->setOffsetY((int) round(($slideHeight - $displayHeight) / 2))
            ->setWidth($displayWidth)
            ->setHeight($displayHeight);
        $slide->addShape($drawing);
    }

    $outputName = 'pdf_to_powerpoint_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pptx';
    $outputPath = $uploadsDirectory . '/' . $outputName;
    \PhpOffice\PhpPresentation\IOFactory::createWriter($presentation, 'PowerPoint2007')->save($outputPath);

    if (!file_exists($outputPath) || filesize($outputPath) === 0) {
        throw new RuntimeException('The PowerPoint file could not be created.');
    }

    $archive = new ZipArchive();

    if ($archive->open($outputPath, ZipArchive::CHECKCONS) !== true) {
        throw new RuntimeException('The PowerPoint file could not be verified.');
    }

    $hasContentTypes = $archive->locateName('[Content_Types].xml') !== false;
    $hasPresentation = $archive->locateName('ppt/presentation.xml') !== false;
    $slideCount = 0;

    for ($index = 0; $index < $archive->numFiles; $index++) {
        if (preg_match('#^ppt/slides/slide[0-9]+\\.xml$#', $archive->getNameIndex($index))) {
            $slideCount++;
        }
    }

    $archive->close();

    if (!$hasContentTypes || !$hasPresentation || $slideCount !== count($renderedFiles)) {
        throw new RuntimeException('The PowerPoint file could not be verified.');
    }

    $pptxOriginalName = preg_replace('/\.pdf$/i', '.pptx', $originalName);
    $fileId = registerProcessedFile($pdo, $user['id'], $pptxOriginalName, $outputName, $outputPath, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    
    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) {
        $downloadUrl = 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'Converted ' . count($renderedFiles) . ' PDF page(s) into PowerPoint slides.',
        'download_url' => 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName),
        'download_text' => 'Download PowerPoint File'
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', $e instanceof RuntimeException ? $e->getMessage() : 'Unable to convert the PDF to PowerPoint.');
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e instanceof RuntimeException ? $e->getMessage() : 'Unable to convert the PDF to PowerPoint.'
    ], JSON_UNESCAPED_UNICODE);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }

    foreach (glob($renderedFileGlob ?? '') ?: [] as $renderedFile) {
        if (file_exists($renderedFile)) {
            @unlink($renderedFile);
        }
    }
}
