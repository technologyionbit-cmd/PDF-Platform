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
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'search-pdf', $originalName);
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
$temporaryTextFiles = [];

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('Composer autoload.php was not found.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('FPDI is not installed.');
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

    $rawSearchTerm = $_POST['search_term'] ?? '';

    if (!is_string($rawSearchTerm)) {
        throw new RuntimeException('Please enter a valid word or phrase to search for.');
    }

    $searchTerm = trim($rawSearchTerm);

    if ($searchTerm === '') {
        throw new RuntimeException('Please enter a word or phrase to search for.');
    }

    if (!mb_check_encoding($searchTerm, 'UTF-8')) {
        throw new RuntimeException('The search term must be valid UTF-8 text.');
    }

    if (mb_strlen($searchTerm, 'UTF-8') > 500) {
        throw new RuntimeException('The search term must not exceed 500 characters.');
    }

    $normalizedSearchTerm = preg_replace('/\s+/u', ' ', $searchTerm);

    if ($normalizedSearchTerm === null || $normalizedSearchTerm === '') {
        throw new RuntimeException('Please enter a valid word or phrase to search for.');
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
    $temporaryInput = $uploadsDirectory . '/search_pdf_input_' . $token . '.pdf';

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

    $totalMatches = 0;
    $pages = [];
    $pageMatches = [];
    $searchLength = mb_strlen($normalizedSearchTerm, 'UTF-8');

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $pageTextPath = $uploadsDirectory . '/search_pdf_text_' . $token . '_' . $pageNumber . '.txt';
        $temporaryTextFiles[] = $pageTextPath;

        $command =
            escapeshellarg($ghostscript) .
            ' -sDEVICE=txtwrite' .
            ' -dFirstPage=' . $pageNumber .
            ' -dLastPage=' . $pageNumber .
            ' -dNOPAUSE' .
            ' -dBATCH' .
            ' -dSAFER' .
            ' -sOutputFile=' . escapeshellarg($pageTextPath) .
            ' ' . escapeshellarg($temporaryInput) .
            ' 2>&1';

        exec($command, $commandOutput, $returnCode);

        if ($returnCode !== 0 || !file_exists($pageTextPath)) {
            throw new RuntimeException("Ghostscript could not extract text from page {$pageNumber}.");
        }

        $pageText = file_get_contents($pageTextPath);

        if ($pageText === false) {
            throw new RuntimeException("Text from page {$pageNumber} could not be read.");
        }

        if (!mb_check_encoding($pageText, 'UTF-8')) {
            throw new RuntimeException("Text extracted from page {$pageNumber} is not valid UTF-8.");
        }

        // Collapse normal whitespace only, preserving punctuation for exact matching.
        $normalizedPageText = preg_replace('/\s+/u', ' ', $pageText);

        if ($normalizedPageText === null) {
            throw new RuntimeException("Text from page {$pageNumber} could not be processed.");
        }

        $pageMatchCount = 0;
        $offset = 0;

        while (($position = mb_stripos($normalizedPageText, $normalizedSearchTerm, $offset, 'UTF-8')) !== false) {
            $pageMatchCount++;
            $offset = $position + $searchLength;
        }

        if ($pageMatchCount > 0) {
            $totalMatches += $pageMatchCount;
            $pages[] = $pageNumber;
            $pageMatches[] = [
                'page' => $pageNumber,
                'matches' => $pageMatchCount
            ];
        }
    }

    $message = $totalMatches > 0
        ? "Found {$totalMatches} match(es) on " . count($pages) . ' page(s).'
        : 'No matches were found in the extracted PDF text.';

        if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    echo json_encode([
        'success' => true,
        'message' => $message,
        'search_term' => $searchTerm,
        'total_pages' => $totalPages,
        'total_matches' => $totalMatches,
        'pages' => $pages,
        'page_matches' => $pageMatches
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ], JSON_UNESCAPED_UNICODE);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }

    foreach ($temporaryTextFiles as $temporaryTextFile) {
        if (file_exists($temporaryTextFile)) {
            @unlink($temporaryTextFile);
        }
    }
}
