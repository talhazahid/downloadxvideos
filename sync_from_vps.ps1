param(
  [string]$HostAlias = "savevideoz",
  [string]$RemotePath = "~/savevideospk",
  [string]$LocalPath = "D:\\Projects\\Personal Work\\Savevideospk"
)

$ErrorActionPreference = "Stop"

$excludes = @(
  "node_modules",
  "logs",
  "downloads",
  "thumbnails",
  ".wwebjs_auth",
  ".tmp",
  ".tmp_push_worktree_*",
  "*.log",
  "*.mp4",
  ".git"
)

$localTmp = Join-Path $LocalPath ".tmp_vps_sync.tgz"
$remoteTmp = "/tmp/savevideospk_sync.tgz"
$excludeArgs = ($excludes | ForEach-Object { "--exclude='$($_)'" }) -join " "

Write-Host "Creating remote archive on $HostAlias..."
ssh $HostAlias "cd $RemotePath && tar czf $remoteTmp $excludeArgs ."

Write-Host "Downloading archive to $localTmp..."
scp "$HostAlias:$remoteTmp" $localTmp

Write-Host "Extracting into $LocalPath..."
tar xzf $localTmp -C $LocalPath --exclude=".git"

Remove-Item $localTmp -Force
ssh $HostAlias "rm -f $remoteTmp"

Write-Host "Sync complete."
