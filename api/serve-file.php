<?php
// Only allow GET requests
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

if (!isset($_GET['file']) || empty($_GET['file'])) {
    http_response_code(400);
    echo json_encode(['error' => 'File parameter is required']);
    exit;
}

$filename = basename($_GET['file']); // Prevent directory traversal
$filePath = __DIR__ . '/../downloads/' . $filename;

// Check if file exists
if (!file_exists($filePath)) {
    http_response_code(404);
    echo json_encode(['error' => 'File not found']);
    exit;
}

// Check if file should be deleted (cleanup old files)
$deleteMarker = $filePath . '.delete';
if (file_exists($deleteMarker)) {
    $deleteTime = (int)file_get_contents($deleteMarker);
    if (time() > $deleteTime) {
        // File is expired, delete it
        unlink($filePath);
        unlink($deleteMarker);
        http_response_code(404);
        echo json_encode(['error' => 'File has expired']);
        exit;
    }
}

// Get file info
$fileSize = filesize($filePath);
$mimeType = mime_content_type($filePath);

// Set headers for file download
header('Content-Type: ' . $mimeType);
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . $fileSize);
header('Cache-Control: no-cache, must-revalidate');
header('Expires: Sat, 26 Jul 1997 05:00:00 GMT');

// Output file
readfile($filePath);
exit;
?>