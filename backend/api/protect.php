<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.'
    ]);
    exit;
}

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'protect-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$outputPath = null;

try {
    if (!isset($_FILES['file'])) {
        throw new RuntimeException('Please upload one PDF file.');
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF could not be processed.');
    }

    $temporaryFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $password = (string)($_POST['password'] ?? '');

    if (trim($password) === '') {
        throw new RuntimeException('Please enter a password.');
    }

    $ghostscript = 'C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe';

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'protected_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $command =
        escapeshellarg($ghostscript) .
        ' -sDEVICE=pdfwrite' .
        ' -dCompatibilityLevel=1.4' .
        ' -dNOPAUSE' .
        ' -dBATCH' .
        ' -dSAFER' .
        ' -sOwnerPassword=' . escapeshellarg($password) .
        ' -sUserPassword=' . escapeshellarg($password) .
        ' -sOutputFile=' . escapeshellarg($outputPath) .
        ' ' . escapeshellarg($temporaryFile);

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0 || !file_exists($outputPath)) {
        throw new RuntimeException('Ghostscript failed to protect the PDF.');
    }
    
    $pdfOriginalName = preg_replace('/\.pdf$/i', '_protected.pdf', $originalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            $pdfOriginalName,
            $outputName,
            $outputPath,
            'application/pdf'
        );

        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors
    }

    if ($jobId) {
        $downloadUrl = 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF protected successfully!',
        'download_url' =>
            'http://localhost/OnlinePDFPlatform/backend/uploads/' .
            rawurlencode($outputName),
        'download_text' => 'Download Protected PDF'
    ]);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }
    
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
