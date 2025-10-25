#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Configuration
const downloadsDir = path.join(__dirname, 'downloads');
const CLEANUP_TIME = 30 * 60 * 1000; // 30 minutes in milliseconds

// Simple logging
function log(message) {
    const timestamp = new Date().toISOString();
    console.log(`${timestamp} - ${message}`);
}

function cleanupOldFiles() {
    try {
        if (!fs.existsSync(downloadsDir)) {
            log('Downloads directory does not exist, skipping cleanup');
            return;
        }

        const files = fs.readdirSync(downloadsDir);
        const now = Date.now();
        let filesDeleted = 0;
        let thumbnailsDeleted = 0;

        // Cleanup old video files
        files.forEach(file => {
            const filePath = path.join(downloadsDir, file);
            try {
                const stats = fs.statSync(filePath);

                // Skip directories
                if (stats.isDirectory()) return;

                // Delete files older than 30 minutes
                if (now - stats.mtime.getTime() > CLEANUP_TIME) {
                    fs.unlinkSync(filePath);
                    log(`Cleaned up old file: ${file}`);
                    filesDeleted++;
                }
            } catch (err) {
                log(`Error processing file ${file}: ${err.message}`);
            }
        });

        // Cleanup old thumbnails
        const thumbnailsDir = path.join(downloadsDir, 'thumbnails');
        if (fs.existsSync(thumbnailsDir)) {
            const thumbnails = fs.readdirSync(thumbnailsDir);
            thumbnails.forEach(file => {
                const filePath = path.join(thumbnailsDir, file);
                try {
                    const stats = fs.statSync(filePath);

                    // Skip directories
                    if (stats.isDirectory()) return;

                    // Delete thumbnails older than 30 minutes
                    if (now - stats.mtime.getTime() > CLEANUP_TIME) {
                        fs.unlinkSync(filePath);
                        log(`Cleaned up old thumbnail: ${file}`);
                        thumbnailsDeleted++;
                    }
                } catch (err) {
                    log(`Error processing thumbnail ${file}: ${err.message}`);
                }
            });
        }

        log(`Cleanup completed: ${filesDeleted} files and ${thumbnailsDeleted} thumbnails deleted`);
    } catch (error) {
        log(`Error during cleanup: ${error.message}`);
        process.exit(1);
    }
}

// Run cleanup
log('Starting cleanup process...');
cleanupOldFiles();
log('Cleanup process finished');
