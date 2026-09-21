<?php
require __DIR__ . '/vendor/autoload.php';

use Kreait\Firebase\Factory;

// Set headers for JSON response
header('Content-Type: application/json');

// Only allow POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only POST allowed']);
    exit;
}

// Get the raw POST body
$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!isset($data['idToken']) || empty($data['idToken'])) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'idToken is required']);
    exit;
}

$idTokenString = $data['idToken'];

try {
    // Initialize Firebase Auth with just the Project ID for token verification
    $factory = (new Factory)->withServiceAccount(__DIR__ . '/firebase_credentials.json');
    $auth = $factory->createAuth();

    // Verify the ID token
    $verifiedIdToken = $auth->verifyIdToken($idTokenString);

    // Retrieve claims
    $uid = $verifiedIdToken->claims()->get('sub');
    $email = $verifiedIdToken->claims()->get('email');
    $emailVerified = $verifiedIdToken->claims()->get('email_verified');
    $name = $verifiedIdToken->claims()->get('name');

    if (!$email) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'No email associated with this token']);
        exit;
    }

    echo json_encode([
        'success' => true,
        'user' => [
            'uid' => $uid,
            'email' => $email,
            'email_verified' => $emailVerified,
            'name' => $name
        ]
    ]);
} catch (\Kreait\Firebase\Exception\Auth\FailedToVerifyToken $e) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'The token is invalid: ' . $e->getMessage()]);
} catch (\Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'An error occurred: ' . $e->getMessage()]);
}
