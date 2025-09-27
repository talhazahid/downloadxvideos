<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// Check server capabilities without using exec()
$capabilities = [];

// Check if curl is available
$capabilities['curl_available'] = function_exists('curl_init');

// Check if downloads directory exists and is writable
$downloadsDir = __DIR__ . '/../downloads';
$capabilities['downloads_writable'] = is_dir($downloadsDir) && is_writable($downloadsDir);

if (!$capabilities['downloads_writable'] && !is_dir($downloadsDir)) {
    // Try to create downloads directory
    $capabilities['downloads_writable'] = mkdir($downloadsDir, 0755, true);
}

// Check disabled functions
$disabledFunctions = explode(',', ini_get('disable_functions'));
$disabledFunctions = array_map('trim', $disabledFunctions);

$capabilities['shell_exec_disabled'] = in_array('shell_exec', $disabledFunctions);
$capabilities['exec_disabled'] = in_array('exec', $disabledFunctions);
$capabilities['system_disabled'] = in_array('system', $disabledFunctions);

// Check PHP version and extensions
$capabilities['php_version'] = phpversion();
$capabilities['json_available'] = function_exists('json_encode');
$capabilities['file_get_contents_available'] = function_exists('file_get_contents');

// Server limitations detected
$hasShellAccess = !$capabilities['shell_exec_disabled'] && !$capabilities['exec_disabled'];

$response = [
    'status' => $hasShellAccess ? 'OK' : 'LIMITED',
    'message' => $hasShellAccess ? 'Full functionality available' : 'Limited functionality - shell commands disabled',
    'ytDlpInstalled' => false, // Cannot check without shell access
    'downloadsWritable' => $capabilities['downloads_writable'],
    'phpVersion' => $capabilities['php_version'],
    'timestamp' => date('Y-m-d H:i:s'),
    'capabilities' => $capabilities,
    'limitations' => []
];

if (!$hasShellAccess) {
    $response['limitations'][] = 'Shell execution functions (exec, shell_exec) are disabled';
    $response['limitations'][] = 'Cannot use yt-dlp or external downloaders';
    $response['limitations'][] = 'Video info extraction is limited to oEmbed/API calls';
    $response['limitations'][] = 'Consider upgrading to VPS hosting for full functionality';
}

if (!$capabilities['curl_available']) {
    $response['limitations'][] = 'cURL is not available - limited web requests';
    $response['status'] = 'ERROR';
}

if (!$capabilities['downloads_writable']) {
    $response['limitations'][] = 'Downloads directory is not writable';
    if ($response['status'] === 'OK') {
        $response['status'] = 'LIMITED';
    }
}

// Set appropriate HTTP status
if ($response['status'] === 'ERROR') {
    http_response_code(500);
} elseif ($response['status'] === 'LIMITED') {
    http_response_code(206); // Partial Content
}

echo json_encode($response, JSON_PRETTY_PRINT);
?>