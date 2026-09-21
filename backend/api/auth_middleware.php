<?php

function setCorsHeaders() {
    header("Content-Type: application/json");
    header("Access-Control-Allow-Origin: http://localhost:5173");
    header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
    header("Access-Control-Allow-Headers: Content-Type, Authorization");
    
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(200);
        exit;
    }
}

function respondJson($success, $message, $data = null, $statusCode = 200) {
    http_response_code($statusCode);
    $response = [
        "success" => $success,
        "message" => $message
    ];
    if ($data !== null) {
        foreach($data as $key => $value) {
            $response[$key] = $value;
        }
    }
    echo json_encode($response);
    exit;
}

function getBearerToken() {
    $headers = null;
    if (isset($_SERVER['Authorization'])) {
        $headers = trim($_SERVER["Authorization"]);
    } else if (isset($_SERVER['HTTP_AUTHORIZATION'])) { 
        $headers = trim($_SERVER["HTTP_AUTHORIZATION"]);
    } elseif (function_exists('apache_request_headers')) {
        $requestHeaders = apache_request_headers();
        $requestHeaders = array_combine(array_map('ucwords', array_keys($requestHeaders)), array_values($requestHeaders));
        if (isset($requestHeaders['Authorization'])) {
            $headers = trim($requestHeaders['Authorization']);
        }
    }
    
    if (!empty($headers)) {
        if (preg_match('/Bearer\s(\S+)/', $headers, $matches)) {
            return $matches[1];
        }
    }
    return null;
}

function validateSession($pdo) {
    $token = getBearerToken();
    if (!$token) {
        return false;
    }
    
    $stmt = $pdo->prepare("
        SELECT u.id, u.name, u.email, u.role, u.is_active 
        FROM users u
        JOIN user_sessions s ON u.id = s.user_id
        WHERE s.session_token = :token AND s.expires_at > NOW()
    ");
    $stmt->execute([':token' => $token]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if ($user && isset($user['is_active']) && $user['is_active'] == 0) {
        return false;
    }
    
    return $user ?: false;
}

function requireUser($pdo) {
    $user = validateSession($pdo);
    if (!$user) {
        respondJson(false, "Unauthorized: Invalid or expired session.", null, 401);
    }
    return $user;
}

function requireAdmin($pdo) {
    $user = requireUser($pdo);
    if ($user['role'] !== 'admin') {
        respondJson(false, "Forbidden: Admin access required.", null, 403);
    }
    return $user;
}
