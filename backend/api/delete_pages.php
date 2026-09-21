<?php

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

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

$jobId = null;


try {

    // =====================================================
    // LOAD COMPOSER / FPDI
    // =====================================================

    $autoloadCandidates = [
        __DIR__ . '/../vendor/autoload.php',
        __DIR__ . '/../../vendor/autoload.php',
    ];

    $autoload = null;

    foreach ($autoloadCandidates as $candidate) {
        if (file_exists($candidate)) {
            $autoload = $candidate;
            break;
        }
    }

    if ($autoload === null) {
        throw new RuntimeException(
            'Composer autoload.php was not found.'
        );
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException(
            'FPDI is not installed.'
        );
    }

    // =====================================================
    // CHECK UPLOADED FILE
    // =====================================================

    if (!isset($_FILES['file'])) {
        throw new RuntimeException(
            'Please upload a PDF file.'
        );
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException(
            'The uploaded file could not be processed.'
        );
    }

    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'delete-pages', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');


    $extension = strtolower(
        pathinfo($originalName, PATHINFO_EXTENSION)
    );

    if ($extension !== 'pdf') {
        throw new RuntimeException(
            'Only PDF files are supported.'
        );
    }

    if (!is_uploaded_file($_FILES['file']['tmp_name'])) {
        throw new RuntimeException(
            'Invalid uploaded file.'
        );
    }

    // =====================================================
    // READ PAGES TO DELETE
    // =====================================================

    $pagesInput = trim(
        (string)($_POST['pages'] ?? '')
    );

    if ($pagesInput === '') {
        throw new RuntimeException(
            'Please specify the pages to delete.'
        );
    }

    /*
     * Supported formats:
     *
     * 2
     * 2,4,7
     * 2-4
     * 2,4-6,9
     */

    $pagesToDelete = [];

    foreach (explode(',', $pagesInput) as $part) {

        $part = trim($part);

        if ($part === '') {
            continue;
        }

        // Single page: 2
        if (preg_match('/^(\d+)$/', $part, $matches)) {

            $page = (int)$matches[1];

            if ($page < 1) {
                throw new RuntimeException(
                    'Page numbers must start at 1.'
                );
            }

            $pagesToDelete[$page] = true;

            continue;
        }

        // Range: 2-4
        if (
            preg_match(
                '/^(\d+)\s*-\s*(\d+)$/',
                $part,
                $matches
            )
        ) {

            $start = (int)$matches[1];
            $end = (int)$matches[2];

            if ($start < 1 || $end < $start) {
                throw new RuntimeException(
                    "Invalid page range: {$part}"
                );
            }

            // Prevent extremely large ranges
            if (($end - $start) > 1000) {
                throw new RuntimeException(
                    'The page range is too large.'
                );
            }

            for (
                $page = $start;
                $page <= $end;
                $page++
            ) {
                $pagesToDelete[$page] = true;
            }

            continue;
        }

        throw new RuntimeException(
            "Invalid page value: {$part}. Use formats like 2,4,7 or 2-4."
        );
    }

    if (empty($pagesToDelete)) {
        throw new RuntimeException(
            'Please specify at least one valid page.'
        );
    }

    // =====================================================
    // UPLOAD DIRECTORY
    // =====================================================

    $uploadsDir = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDir)) {

        if (!mkdir($uploadsDir, 0775, true)) {
            throw new RuntimeException(
                'Unable to create the uploads directory.'
            );
        }
    }

    // =====================================================
    // TEMP INPUT / OUTPUT
    // =====================================================

    $tempInput =
        $uploadsDir .
        '/delete_input_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputName =
        'deleted_pages_' .
        date('Ymd_His') .
        '_' .
        bin2hex(random_bytes(5)) .
        '.pdf';

    $outputPath = $uploadsDir . '/' . $outputName;

    // =====================================================
    // MOVE UPLOADED PDF
    // =====================================================

    if (
        !move_uploaded_file(
            $_FILES['file']['tmp_name'],
            $tempInput
        )
    ) {
        throw new RuntimeException(
            'Unable to store the uploaded PDF.'
        );
    }

    try {

        // =================================================
        // OPEN PDF WITH FPDI
        // =================================================

        $pdf = new \setasign\Fpdi\Fpdi();

        $totalPages = $pdf->setSourceFile(
            $tempInput
        );

        // =================================================
        // VALIDATE PAGE NUMBERS
        // =================================================

        foreach (
            array_keys($pagesToDelete)
            as $page
        ) {

            if ($page > $totalPages) {

                throw new RuntimeException(
                    "Page {$page} does not exist. " .
                    "The PDF has {$totalPages} pages."
                );
            }
        }

        if (count($pagesToDelete) >= $totalPages) {

            throw new RuntimeException(
                'You cannot delete all pages from the PDF.'
            );
        }

        // =================================================
        // COPY ALL PAGES EXCEPT SELECTED ONES
        // =================================================

        for (
            $pageNo = 1;
            $pageNo <= $totalPages;
            $pageNo++
        ) {

            if (isset($pagesToDelete[$pageNo])) {
                continue;
            }

            $templateId = $pdf->importPage(
                $pageNo
            );

            $size = $pdf->getTemplateSize(
                $templateId
            );

            $pdf->AddPage(
                $size['orientation'],
                [
                    $size['width'],
                    $size['height']
                ]
            );

            $pdf->useTemplate(
                $templateId
            );
        }

        // =================================================
        // SAVE OUTPUT
        // =================================================

        $pdf->Output(
            'F',
            $outputPath
        );

    } finally {

        if (file_exists($tempInput)) {
            @unlink($tempInput);
        }
    }

    // =====================================================
    // CHECK OUTPUT
    // =====================================================

    if (!file_exists($outputPath)) {

        throw new RuntimeException(
            'The output PDF could not be created.'
        );
    }

    // =====================================================
    // REGISTER FILE
    // =====================================================

    $pdfOriginalName = preg_replace('/\.pdf$/i', '_deleted_pages.pdf', $originalName);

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

    // =====================================================
    // DOWNLOAD URL
    // =====================================================

    $downloadUrl =
        'http://localhost/OnlinePDFPlatform/backend/uploads/' .
        rawurlencode($outputName);

    // =====================================================
    // SUCCESS RESPONSE
    // =====================================================

    
    if ($jobId) { updateJobStatus($pdo, $jobId, 'completed'); }
    echo json_encode([
        'success' => true,
        'message' =>
            'Selected PDF pages deleted successfully!',
        'download_url' => $downloadUrl,
        'download_text' =>
            'Download PDF Without Deleted Pages',
        'total_pages' => $totalPages,
        'deleted_pages' =>
            array_map(
                'intval',
                array_keys($pagesToDelete)
            ),
        'remaining_pages' =>
            $totalPages -
            count($pagesToDelete)
    ]);

} catch (Throwable $e) {

    if ($jobId) { updateJobStatus($pdo, $jobId, 'failed'); }
    http_response_code(400);

    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}