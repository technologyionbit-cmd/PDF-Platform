<?php
ini_set('display_errors', 0);
header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    exit(0);
}

require_once "../config/database.php";
require_once "auth_middleware.php";

function respond($success, $message, $data = null, $statusCode = 200) {
    http_response_code($statusCode);
    $response = ["success" => $success, "message" => $message];
    if ($data !== null) {
        $response["data"] = $data;
    }
    echo json_encode($response);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respond(false, "Only POST requests are allowed.", null, 405);
}

// Authenticate user
$user = requireUser($pdo);

if (!isset($_FILES["file"]) || $_FILES["file"]["error"] !== UPLOAD_ERR_OK) {
    respond(false, "No file uploaded or an upload error occurred.", null, 400);
}

$file = $_FILES["file"];
$originalName = basename($file["name"]);
$fileSize = $file["size"];
$mimeType = $file["type"];

// Validate file type (allow PDF for now, but could be extended)
if ($mimeType !== "application/pdf") {
    respond(false, "Only PDF files are allowed.", null, 400);
}

$uploadDirectory = __DIR__ . "/../uploads/";
if (!is_dir($uploadDirectory) && !mkdir($uploadDirectory, 0777, true)) {
    respond(false, "Server error: Unable to create upload directory.", null, 500);
}

// Generate unique stored name
$storedName = uniqid() . "_" . bin2hex(random_bytes(8)) . ".pdf";
$filePath = $uploadDirectory . $storedName;

if (!move_uploaded_file($file["tmp_name"], $filePath)) {
    respond(false, "Server error: Unable to save uploaded file.", null, 500);
}

// Store in database
try {
    $stmt = $pdo->prepare("INSERT INTO files (user_id, original_name, stored_name, file_path, mime_type, file_size) VALUES (:user_id, :original_name, :stored_name, :file_path, :mime_type, :file_size)");
    $stmt->execute([
        ":user_id" => $user["id"],
        ":original_name" => $originalName,
        ":stored_name" => $storedName,
        ":file_path" => $filePath,
        ":mime_type" => $mimeType,
        ":file_size" => $fileSize
    ]);

    $fileId = $pdo->lastInsertId();

    $stmt = $pdo->prepare("SELECT * FROM files WHERE id = :id");
    $stmt->execute([":id" => $fileId]);
    $fileRecord = $stmt->fetch(PDO::FETCH_ASSOC);

    respond(true, "File uploaded successfully.", $fileRecord, 201);
} catch (PDOException $e) {
    // If DB fails, remove the uploaded file
    if (file_exists($filePath)) {
        unlink($filePath);
    }
    respond(false, "Database error: " . $e->getMessage(), null, 500);
}
