<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// Check if yt-dlp is available
$ytDlpInstalled = false;
$ytDlpPath = exec('which yt-dlp 2>/dev/null');

if (!empty($ytDlpPath)) {
    $ytDlpInstalled = true;
} else {
    // Try python-based execution
    $testCommand = "python3 -m yt_dlp --version 2>/dev/null";
    $testResult = exec($testCommand);
    if (!empty($testResult)) {
        $ytDlpInstalled = true;
    }
}

// Check if downloads directory is writable
$downloadsDir = __DIR__ . '/../downloads';
$downloadsWritable = is_dir($downloadsDir) && is_writable($downloadsDir);

if (!$downloadsWritable && !is_dir($downloadsDir)) {
    // Try to create downloads directory
    $downloadsWritable = mkdir($downloadsDir, 0755, true);
}

$response = [
    'status' => 'OK',
    'message' => 'Video Downloader API is running',
    'ytDlpInstalled' => $ytDlpInstalled,
    'downloadsWritable' => $downloadsWritable,
    'phpVersion' => phpversion(),
    'timestamp' => date('Y-m-d H:i:s')
];

// Set appropriate HTTP status
if (!$ytDlpInstalled) {
    http_response_code(500);
    $response['status'] = 'ERROR';
    $response['message'] = 'yt-dlp is not installed';
} elseif (!$downloadsWritable) {
    http_response_code(500);
    $response['status'] = 'ERROR';
    $response['message'] = 'Downloads directory is not writable';
}

echo json_encode($response);
?>