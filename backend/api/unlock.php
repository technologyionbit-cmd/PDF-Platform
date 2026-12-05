<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

require_once __DIR__ . '/../config/bootstrap.php';
require_once __DIR__ . '/../lib/pdf_password.php';
setCorsHeaders();

/** Temporary path of the single uploaded PDF; refuses a missing or repeated "file" upload. */
function fh_unlock_uploaded_pdf(): string
{
    $file = $_FILES['file'] ?? null;
    if (!is_array($file) || is_array($file['name'] ?? null) || (int)($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        fh_api_error('upload_count', [], 400, 'Please upload one PDF file.');
    }
    return (string)$file['tmp_name'];
}

/** The PDF's encryption fields; refuses a damaged PDF and one that is not encrypted. */
function fh_unlock_read_encryption(string $path): array
{
    try {
        $encryption = FhPdfStructure::fromFile($path)->encryption();
    } catch (FhPdfException $e) {
        fh_api_error('pdf_damaged');
    }
    if ($encryption === null) {
        fh_api_error('pdf_not_encrypted');
    }
    return $encryption;
}

/** Refuses a password the server cannot pass to Ghostscript (blank, too long, unsupported characters). */
function fh_unlock_assert_password_usable(string $password): void
{
    $problem = fh_pdf_password_error($password, false);
    if ($problem !== null) {
        fh_api_error(fh_error_code_for_message($problem)[0], [], 400, $problem);
    }
}

/**
 * Refuses a wrong password and protection a password cannot remove. Returns whether the
 * password was confirmed: a later Ghostscript failure is then not a password problem.
 */
function fh_unlock_assert_password_opens(array $encryption, string $password): bool
{
    $result = fh_pdf_password_check($encryption, $password);
    if ($result === FH_PDF_PASSWORD_UNSUPPORTED) {
        fh_api_error('pdf_encryption_unsupported');
    }
    if ($result === FH_PDF_PASSWORD_WRONG) {
        fh_api_error('password_wrong');
    }
    return $result === FH_PDF_PASSWORD_OK;
}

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
fh_validate_uploads(['file' => 'pdf']);
// Refuse before a job is created when the engine is missing (no failed job, no notification).
if (!fh_ghostscript_available()) {
    fh_api_error('engine_unavailable', ['engine' => 'ghostscript']);
}

// Everything that can be refused is refused here, before a job exists.
$temporaryFile = fh_unlock_uploaded_pdf();
$password = (string)($_POST['password'] ?? '');
$encryption = fh_unlock_read_encryption($temporaryFile);
fh_unlock_assert_password_usable($password);
$passwordConfirmed = fh_unlock_assert_password_opens($encryption, $password);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'unlock-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$outputPath = null;

try {
    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'unlocked_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    // A confirmed password cannot be the cause of a failure from here on.
    $failureMessage = $passwordConfirmed
        ? fh_error_message('unlock_failed')
        : 'Unable to unlock the PDF with the supplied password.';

    // The password goes through a private argument file, never the command line.
    fh_ghostscript_run([
        '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.4', '-dNOPAUSE', '-dBATCH',
        '-sOutputFile=' . $outputPath, $temporaryFile,
    ], $failureMessage, [
        'secret_args' => ['-sPDFPassword=' . $password],
        'outputs' => [$outputPath],
    ]);

    if (!file_exists($outputPath)) {
        throw new RuntimeException($failureMessage);
    }

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'unlocked'), // T5-12: never the input's exact name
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
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF unlocked successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Unlocked PDF'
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
        'message' => fh_public_error($e)
    ]);
}
