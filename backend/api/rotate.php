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
    $jobId = createProcessingJob($pdo, $user['id'], 'rotate-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}



$outputPath = null;

try {

    /*
    |--------------------------------------------------------------------------
    | Composer / FPDI
    |--------------------------------------------------------------------------
    */

    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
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


    /*
    |--------------------------------------------------------------------------
    | Validate uploaded PDF
    |--------------------------------------------------------------------------
    */

    if (!isset($_FILES['file'])) {
        throw new RuntimeException(
            'Please upload one PDF file.'
        );
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException(
            'The uploaded PDF could not be processed.'
        );
    }

    $temporaryFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException(
            'Invalid uploaded file.'
        );
    }

    if (
        strtolower(
            pathinfo($originalName, PATHINFO_EXTENSION)
        ) !== 'pdf'
    ) {
        throw new RuntimeException(
            'Only PDF files are supported.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Validate rotation
    |--------------------------------------------------------------------------
    */

    $rotation = (int)($_POST['rotation'] ?? 0);

    $allowedRotations = [90, 180, 270];

    if (!in_array($rotation, $allowedRotations, true)) {
        throw new RuntimeException(
            'Invalid rotation angle. Allowed values are 90, 180, or 270.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Upload directory
    |--------------------------------------------------------------------------
    */

    $uploadsDirectory = fh_storage_dir('files');

    if (
        !is_dir($uploadsDirectory) &&
        !mkdir($uploadsDirectory, 0775, true)
    ) {
        throw new RuntimeException(
            'Unable to create the uploads directory.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Output filename
    |--------------------------------------------------------------------------
    */

    $outputName =
        'rotated_' .
        date('Ymd_His') .
        '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath =
        $uploadsDirectory . '/' . $outputName;


  /*
|--------------------------------------------------------------------------
| Create rotated PDF
|--------------------------------------------------------------------------
*/

$pdf = new \setasign\Fpdi\Fpdi();

$totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {

    $templateId = $pdf->importPage($pageNumber);

    $sourceSize = $pdf->getTemplateSize($templateId);

    $sourceWidth = $sourceSize['width'];
    $sourceHeight = $sourceSize['height'];

    $orientation =
        $sourceWidth > $sourceHeight
            ? 'L'
            : 'P';

    /*
     * FPDI/FPDF supports page rotation directly
     * through the third argument of AddPage().
     */

    $pdf->AddPage(
        $orientation,
        [$sourceWidth, $sourceHeight],
        $rotation
    );

    /*
     * Keep the imported page exactly as it is.
     * The page rotation is applied at PDF page level.
     */

    $pdf->useTemplate(
        $templateId,
        0,
        0,
        $sourceWidth,
        $sourceHeight
    );
}
    /*
    |--------------------------------------------------------------------------
    | Save PDF
    |--------------------------------------------------------------------------
    */

    $pdf->Output(
        'F',
        $outputPath
    );


    if (!file_exists($outputPath)) {
        throw new RuntimeException(
            'The rotated PDF could not be created.'
        );
    }


    /*
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}



$outputPath = null;

try {

    /*
    |--------------------------------------------------------------------------
    | Composer / FPDI
    |--------------------------------------------------------------------------
    */

    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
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


    /*
    |--------------------------------------------------------------------------
    | Validate uploaded PDF
    |--------------------------------------------------------------------------
    */

    if (!isset($_FILES['file'])) {
        throw new RuntimeException(
            'Please upload one PDF file.'
        );
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException(
            'The uploaded PDF could not be processed.'
        );
    }

    $temporaryFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException(
            'Invalid uploaded file.'
        );
    }

    if (
        strtolower(
            pathinfo($originalName, PATHINFO_EXTENSION)
        ) !== 'pdf'
    ) {
        throw new RuntimeException(
            'Only PDF files are supported.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Validate rotation
    |--------------------------------------------------------------------------
    */

    $rotation = (int)($_POST['rotation'] ?? 0);

    $allowedRotations = [90, 180, 270];

    if (!in_array($rotation, $allowedRotations, true)) {
        throw new RuntimeException(
            'Invalid rotation angle. Allowed values are 90, 180, or 270.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Upload directory
    |--------------------------------------------------------------------------
    */

    $uploadsDirectory = fh_storage_dir('files');

    if (
        !is_dir($uploadsDirectory) &&
        !mkdir($uploadsDirectory, 0775, true)
    ) {
        throw new RuntimeException(
            'Unable to create the uploads directory.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Output filename
    |--------------------------------------------------------------------------
    */

    $outputName =
        'rotated_' .
        date('Ymd_His') .
        '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath =
        $uploadsDirectory . '/' . $outputName;


  /*
|--------------------------------------------------------------------------
| Create rotated PDF
|--------------------------------------------------------------------------
*/

$pdf = new \setasign\Fpdi\Fpdi();

$totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {

    $templateId = $pdf->importPage($pageNumber);

    $sourceSize = $pdf->getTemplateSize($templateId);

    $sourceWidth = $sourceSize['width'];
    $sourceHeight = $sourceSize['height'];

    $orientation =
        $sourceWidth > $sourceHeight
            ? 'L'
            : 'P';

    /*
     * FPDI/FPDF supports page rotation directly
     * through the third argument of AddPage().
     */

    $pdf->AddPage(
        $orientation,
        [$sourceWidth, $sourceHeight],
        $rotation
    );

    /*
     * Keep the imported page exactly as it is.
     * The page rotation is applied at PDF page level.
     */

    $pdf->useTemplate(
        $templateId,
        0,
        0,
        $sourceWidth,
        $sourceHeight
    );
}
    /*
    |--------------------------------------------------------------------------
    | Save PDF
    |--------------------------------------------------------------------------
    */

    $pdf->Output(
        'F',
        $outputPath
    );


    if (!file_exists($outputPath)) {
        throw new RuntimeException(
            'The rotated PDF could not be created.'
        );
    }


    /*
    |--------------------------------------------------------------------------
    | Response
    |--------------------------------------------------------------------------
    */

    $pdfOriginalName = pathinfo($originalName, PATHINFO_FILENAME) . '.pdf';
    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        fh_output_name($_FILES['file']['name'] ?? null, 'rotated'), // T5-12: never the input's exact name
        $outputName,
        $outputPath,
        'application/pdf'
    );

    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF rotated successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Rotated PDF'
    ]);

} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }

    if (
        $outputPath !== null &&
        file_exists($outputPath)
    ) {
        @unlink($outputPath);
    }

    http_response_code(400);

    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ]);
}
