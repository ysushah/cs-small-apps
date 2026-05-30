<?php
// Set headers
header('Content-Type: application/json');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// Load configurations
require_once __DIR__ . '/config.php';

// Start session securely
session_start([
    'cookie_httponly' => true,
    'cookie_samesite' => 'Strict'
]);

$action = isset($_GET['action']) ? $_GET['action'] : '';

// Helper function to return JSON response and exit
function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data);
    exit;
}

// Check authorization helper
function isAuthenticated() {
    return isset($_SESSION['authenticated']) && $_SESSION['authenticated'] === true;
}

switch ($action) {
    case 'check_auth':
        sendResponse(['authenticated' => isAuthenticated()]);
        break;

    case 'login':
        $input = json_decode(file_get_contents('php://input'), true);
        $password = isset($input['password']) ? $input['password'] : '';

        if ($password === APP_PASSWORD) {
            $_SESSION['authenticated'] = true;
            sendResponse(['success' => true]);
        } else {
            sendResponse(['success' => false, 'error' => 'Invalid password'], 401);
        }
        break;

    case 'load':
        if (!isAuthenticated()) {
            sendResponse(['error' => 'Unauthorized'], 401);
        }

        if (!file_exists(DB_FILE)) {
            // Return empty database schema if file not created yet
            sendResponse(['orders' => []]);
        }

        $content = file_get_contents(DB_FILE);
        if ($content === false) {
            sendResponse(['error' => 'Could not read database file'], 500);
        }

        // Output raw database content as it is already JSON
        echo $content;
        exit;

    case 'save':
        if (!isAuthenticated()) {
            sendResponse(['error' => 'Unauthorized'], 401);
        }

        $input = file_get_contents('php://input');
        
        // Validate JSON
        $decoded = json_decode($input, true);
        if ($decoded === null) {
            sendResponse(['error' => 'Invalid JSON database payload'], 400);
        }

        // Ensure database directory exists
        $dir = dirname(DB_FILE);
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        // Save file
        $bytes = file_put_contents(DB_FILE, $input, LOCK_EX);
        if ($bytes === false) {
            sendResponse(['error' => 'Could not write database file'], 500);
        }

        sendResponse(['success' => true]);
        break;

    case 'logout':
        $_SESSION = [];
        if (ini_get("session.use_cookies")) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000,
                $params["path"], $params["domain"],
                $params["secure"], $params["httponly"]
            );
        }
        session_destroy();
        sendResponse(['success' => true]);
        break;

    default:
        sendResponse(['error' => 'Invalid action'], 400);
        break;
}
?>
