<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.'
    ]);
    exit;
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'pdf-to-jpg', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$temporaryInput = null;
$renderedFiles = [];
$renderedFileGlob = null;
$zipPath = null;
$zip = null;

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('Composer autoload.php was not found.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('FPDI is not installed.');
    }

    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('PHP ZIP support is required.');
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

    $signature = file_get_contents($uploadedFile, false, null, 0, 5);

    if ($signature !== '%PDF-') {
        throw new RuntimeException('The uploaded file is not a valid PDF.');
    }

    $ghostscript = fh_ghostscript_path();

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/pdf_to_jpg_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile, $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded PDF.');
    }

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = fh_fpdi_set_source($pdf, $temporaryInput);

    if ($totalPages < 1) {
        throw new RuntimeException('The PDF does not contain any pages.');
    }

    if ($totalPages > 500) {
        throw new RuntimeException('The PDF must not contain more than 500 pages.');
    }

    $renderPattern = $uploadsDirectory . '/pdf_to_jpg_render_' . $token . '-%d.jpg';
    $renderedFileGlob = $uploadsDirectory . '/pdf_to_jpg_render_' . $token . '-*.jpg';
    // This path is generated server-side. On Windows, escapeshellarg() would
    // replace %d and prevent Ghostscript from creating numbered page images.
    $quotedRenderPattern = '"' . str_replace('"', '""', $renderPattern) . '"';
    $command =
        escapeshellarg($ghostscript) .
        ' -sDEVICE=jpeg' .
        ' -r150' .
        ' -dJPEGQ=90' .
        ' -dFirstPage=1' .
        ' -dLastPage=' . $totalPages .
        ' -dNOPAUSE' .
        ' -dBATCH' .
        ' -dSAFER' .
        ' -sOutputFile=' . $quotedRenderPattern .
        ' ' . escapeshellarg($temporaryInput) .
        ' 2>&1';

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0) {
        throw new RuntimeException('Ghostscript failed to render the PDF pages.');
    }

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $renderedFile = $uploadsDirectory . '/pdf_to_jpg_render_' . $token . '-' . $pageNumber . '.jpg';

        if (!file_exists($renderedFile) || filesize($renderedFile) === 0) {
            throw new RuntimeException('Ghostscript did not render every PDF page.');
        }

        $renderedFiles[] = $renderedFile;
    }

    $zipName = 'pdf_to_jpg_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.zip';
    $zipPath = $uploadsDirectory . '/' . $zipName;
    $zip = new ZipArchive();

    if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        throw new RuntimeException('Unable to create the ZIP file.');
    }

    foreach ($renderedFiles as $index => $renderedFile) {
        $pageNumber = $index + 1;
        $zipEntryName = sprintf('page-%03d.jpg', $pageNumber);

        if (!$zip->addFile($renderedFile, $zipEntryName)) {
            throw new RuntimeException("Unable to add page {$pageNumber} to the ZIP file.");
        }
    }

    if (!$zip->close()) {
        throw new RuntimeException('Unable to finalize the ZIP file.');
    }

    $zip = null;

    if (!file_exists($zipPath) || filesize($zipPath) === 0) {
        throw new RuntimeException('The ZIP file could not be created.');
    }

    $baseNameOriginal = pathinfo($originalName, PATHINFO_FILENAME);

    // The ZIP is what the user downloads: register it so download.php can serve it
    // (outputs are private since Task 0.5; an unregistered file cannot be downloaded).
    $zipFileId = registerProcessedFile($pdo, $user['id'], fh_sanitize_filename($baseNameOriginal, 'document') . '_jpg.zip', $zipName, $zipPath, 'application/zip');
    if (!$zipFileId) {
        throw new RuntimeException('The ZIP file could not be stored.');
    }
    if ($jobId) {
        associateJobFile($pdo, $jobId, $zipFileId, 'output');
    }
    foreach ($renderedFiles as $index => $renderedFile) {
        $pageNumber = $index + 1;
        $pageOriginalName = $baseNameOriginal . '_page_' . $pageNumber . '.jpg';
        $fileNameOnly = basename($renderedFile);
        
        try {
            $fileId = registerProcessedFile($pdo, $user['id'], $pageOriginalName, $fileNameOnly, $renderedFile, 'image/jpeg');
            if ($jobId) {
                associateJobFile($pdo, $jobId, $fileId, 'output');
            }
        } catch (Throwable $dbErr) {
            // Silently ignore DB errors to not break the tool
        }
    }
    
    $isSuccess = true;

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    echo json_encode([
        'success' => true,
        'message' => "Converted {$totalPages} PDF page(s) to JPG images.",
        'download_url' => fh_download_url($zipName),
        'download_text' => 'Download JPG Images'
    ]);
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    if ($zip instanceof ZipArchive) {
        $zip->close();
    }

    if ($zipPath !== null && file_exists($zipPath)) {
        @unlink($zipPath);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ]);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }

    if (empty($isSuccess)) {
        foreach ($renderedFiles as $renderedFile) {
            if (file_exists($renderedFile)) {
                @unlink($renderedFile);
            }
        }

        if ($renderedFileGlob !== null) {
            foreach (glob($renderedFileGlob) ?: [] as $renderedFile) {
                if (file_exists($renderedFile)) {
                    @unlink($renderedFile);
                }
            }
        }
    }
}
