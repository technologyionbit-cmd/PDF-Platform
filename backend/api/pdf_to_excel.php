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
// PDF to Excel converts exactly one PDF. Count every uploaded file in the request (any field
// name, array or not) so extra files are refused before any validation work or job creation.
$submittedFileCount = 0;
foreach ($_FILES as $fileEntry) {
    $uploadErrors = $fileEntry['error'] ?? UPLOAD_ERR_NO_FILE;
    if (!is_array($uploadErrors)) {
        $uploadErrors = [$uploadErrors];
    }
    array_walk_recursive($uploadErrors, static function ($uploadError) use (&$submittedFileCount) {
        if ((int)$uploadError !== UPLOAD_ERR_NO_FILE) {
            $submittedFileCount++;
        }
    });
}
if ($submittedFileCount > 1) {
    fh_api_error('upload_count', [], 400, 'Please select only one PDF file.');
}

// Size, PDF signature, structure and page count (shared upload validation).
fh_validate_uploads(['file' => 'pdf']);

if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])
    || (int)$_FILES['file']['error'] === UPLOAD_ERR_NO_FILE) {
    fh_api_error('upload_count', [], 400, 'Please upload exactly one PDF file.');
}

// The shared validation accepts encrypted PDFs (the Unlock tool needs them); this tool cannot
// convert them, so refuse here instead of sending them to the conversion service.
try {
    $pdfSummary = FhPdfStructure::inspectFile($_FILES['file']['tmp_name']);
} catch (FhPdfException $e) {
    fh_api_error('pdf_damaged');
}
if ($pdfSummary['encrypted']) {
    fh_api_error('pdf_encrypted');
}

// Refuse before a job is created when ConvertAPI is not configured (no failed job, no notification).
if (!fh_convertapi_configured()) {
    fh_api_error('engine_not_configured', ['engine' => 'convertapi']);
}


try {
    $jobId = createProcessingJob($pdo, $user['id'], 'pdf-to-excel', 'PDF to Excel');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$temporaryInput = null;
$outputPath = null;

function createXlsxFromTextLines($text, $outputPath) {
    $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
    $lines = preg_split('/\r\n|\r|\n/', trim($text));

    $sheetRows = '';
    $rowNum = 1;
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '') {
            $rowNum++;
            continue;
        }

        if (strpos($line, "\t") !== false) {
            $cells = explode("\t", $line);
        } elseif (strpos($line, " | ") !== false) {
            $cells = explode(" | ", $line);
        } else {
            $cells = [$line];
        }

        $rowXml = '<row r="' . $rowNum . '">';
        $colIdx = 0;
        foreach ($cells as $cellVal) {
            $cellVal = trim($cellVal);
            $colLetter = chr(65 + ($colIdx % 26));
            $escaped = htmlspecialchars($cellVal, ENT_XML1, 'UTF-8');
            $rowXml .= '<c r="' . $colLetter . $rowNum . '" t="inlineStr"><is><t>' . $escaped . '</t></is></c>';
            $colIdx++;
        }
        $rowXml .= '</row>';
        $sheetRows .= $rowXml;
        $rowNum++;
    }

    $zip = new ZipArchive();
    if ($zip->open($outputPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        return false;
    }

    $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>');

    $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>');

    $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>');

    $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sheet1" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>');

    $zip->addFromString('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>' . $sheetRows . '</sheetData>
</worksheet>');

    $zip->close();
    return true;
}

try {
    $secret = fh_convertapi_secret();
    if (!$secret || trim($secret) === '') {
        throw new RuntimeException('Conversion service is not configured.');
    }

    if (!function_exists('curl_init')) {
        throw new RuntimeException('Server conversion support is unavailable.');
    }

    if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])) {
        throw new RuntimeException('Please upload exactly one PDF file.');
    }

    $uploadedFile = $_FILES['file'];

    if ($uploadedFile['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF file could not be processed.');
    }

    if (!is_uploaded_file($uploadedFile['tmp_name'])) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $originalName = $uploadedFile['name'] ?? 'document.pdf';

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF .pdf files are supported.');
    }

    // Size limits: one per upload kind (MAX_UPLOAD_MB_*), enforced by fh_validate_uploads().

    $signature = file_get_contents($uploadedFile['tmp_name'], false, null, 0, 5);
    if ($signature !== "%PDF-") {
        throw new RuntimeException('The uploaded file is not a valid PDF document.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/pdf_to_excel_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile['tmp_name'], $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded PDF file.');
    }

    // Attempt direct extraction
    $curl = curl_init(fh_convertapi_url('/convert/pdf/to/xlsx'));
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . trim($secret)
        ],
        CURLOPT_POSTFIELDS => [
            'File' => new CURLFile($temporaryInput, 'application/pdf', 'document.pdf')
        ],
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => fh_convertapi_timeout(),
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2
    ]);

    $response = curl_exec($curl);
    $curlError = curl_error($curl);
    $statusCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    // curl_close() is a no-op since PHP 8.0 and deprecated in 8.5
    unset($curl);

    if ($response === false || $curlError !== '') {
        throw new RuntimeException('Unable to contact the conversion service.');
    }

    $data = json_decode($response, true);
    
    $outputName = 'pdf_to_excel_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.xlsx';
    $outputPath = $uploadsDirectory . '/' . $outputName;
    
    if ($statusCode >= 200 && $statusCode < 300 && is_array($data) && !empty($data['Files'][0]['FileData'])) {
        // Direct conversion success
        $xlsxData = base64_decode($data['Files'][0]['FileData'], true);
        if ($xlsxData === false || substr($xlsxData, 0, 4) !== "PK\x03\x04") {
            throw new RuntimeException('The conversion service returned an invalid Excel workbook.');
        }

        if (file_put_contents($outputPath, $xlsxData) === false || filesize($outputPath) === 0) {
            throw new RuntimeException('Unable to save the converted Excel workbook.');
        }
    } else {
        // Fallback to text extraction if no tables
        $errorMsg = isset($data['Message']) ? $data['Message'] : '';
        if (stripos($errorMsg, 'no tables') !== false || stripos($errorMsg, 'failed') !== false) {
            $curlTxt = curl_init(fh_convertapi_url('/convert/pdf/to/txt'));
            curl_setopt_array($curlTxt, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_HTTPHEADER => [
                    'Authorization: Bearer ' . trim($secret)
                ],
                CURLOPT_POSTFIELDS => [
                    'File' => new CURLFile($temporaryInput, 'application/pdf', 'document.pdf')
                ],
                CURLOPT_CONNECTTIMEOUT => 15,
                CURLOPT_TIMEOUT => fh_convertapi_timeout(),
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2
            ]);
            
            $txtResp = curl_exec($curlTxt);
            $txtError = curl_error($curlTxt);
            $txtCode = (int) curl_getinfo($curlTxt, CURLINFO_HTTP_CODE);
            // curl_close() is a no-op since PHP 8.0 and deprecated in 8.5
            unset($curlTxt);
            
            if ($txtResp === false || $txtError !== '') {
                throw new RuntimeException('Unable to contact the fallback conversion service.');
            }
            
            $txtData = json_decode($txtResp, true);
            
            if ($txtCode >= 200 && $txtCode < 300 && is_array($txtData) && !empty($txtData['Files'][0]['FileData'])) {
                $extractedText = base64_decode($txtData['Files'][0]['FileData'], true);
                if (!createXlsxFromTextLines($extractedText, $outputPath) || !file_exists($outputPath) || filesize($outputPath) === 0) {
                    throw new RuntimeException('Failed to build Excel spreadsheet from PDF content.');
                }
            } else {
                throw new RuntimeException('Conversion fallback failed.');
            }
        } else {
            throw new RuntimeException('Conversion failed.');
        }
    }

    $excelOriginalName = pathinfo($originalName, PATHINFO_FILENAME) . '.xlsx';
    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        $excelOriginalName,
        $outputName,
        $outputPath,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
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
        'message' => 'PDF converted to Excel successfully!',
        'download_url' => fh_download_url($outputName),
        'download_text' => 'Download Excel Workbook'
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    $errorMsg = $e instanceof RuntimeException ? fh_public_error($e) : 'Unable to convert the PDF file.';

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', $errorMsg);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $errorMsg
    ], JSON_UNESCAPED_UNICODE);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }
}
