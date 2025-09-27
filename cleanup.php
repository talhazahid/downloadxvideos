<?php
/**
 * Cleanup script for old downloaded files
 * Add this to cPanel cron jobs to run every hour: 0 * * * * /usr/bin/php /path/to/your/site/cleanup.php
 */

$downloadsDir = __DIR__ . '/downloads';

if (!is_dir($downloadsDir)) {
    exit("Downloads directory not found\n");
}

$cleanedFiles = 0;
$totalSize = 0;

// Scan downloads directory
$files = scandir($downloadsDir);

foreach ($files as $file) {
    if ($file === '.' || $file === '..') continue;
    
    $filePath = $downloadsDir . '/' . $file;
    
    // Skip if it's not a file
    if (!is_file($filePath)) continue;
    
    // Check for .delete marker files
    if (substr($file, -7) === '.delete') {
        $deleteTime = (int)file_get_contents($filePath);
        $originalFile = substr($filePath, 0, -7);
        
        // If time has passed and original file exists, delete both
        if (time() > $deleteTime && file_exists($originalFile)) {
            $fileSize = filesize($originalFile);
            unlink($originalFile);
            unlink($filePath);
            $cleanedFiles++;
            $totalSize += $fileSize;
            echo "Deleted expired file: " . basename($originalFile) . "\n";
        }
        // If marker exists but original file doesn't, clean up marker
        elseif (!file_exists($originalFile)) {
            unlink($filePath);
            echo "Cleaned up orphaned marker: " . $file . "\n";
        }
        continue;
    }
    
    // Delete files older than 2 hours (even without markers)
    if (filemtime($filePath) < (time() - 7200)) {
        $fileSize = filesize($filePath);
        unlink($filePath);
        $cleanedFiles++;
        $totalSize += $fileSize;
        echo "Deleted old file: " . $file . "\n";
        
        // Also remove marker if exists
        $markerFile = $filePath . '.delete';
        if (file_exists($markerFile)) {
            unlink($markerFile);
        }
    }
}

// Format file size
function formatBytes($size, $precision = 2) {
    $units = array('B', 'KB', 'MB', 'GB', 'TB');
    
    for ($i = 0; $size > 1024 && $i < count($units) - 1; $i++) {
        $size /= 1024;
    }
    
    return round($size, $precision) . ' ' . $units[$i];
}

if ($cleanedFiles > 0) {
    echo "Cleanup completed: {$cleanedFiles} files removed, " . formatBytes($totalSize) . " freed\n";
} else {
    echo "No files needed cleanup\n";
}
?>