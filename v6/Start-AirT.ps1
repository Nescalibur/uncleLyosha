$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$rootPrefix = $root.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$listener = New-Object -TypeName System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Loopback, 8765)
$mime = @{
  '.html'='text/html; charset=utf-8'; '.htm'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'
  '.js'='application/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.svg'='image/svg+xml'
  '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.webp'='image/webp'; '.gif'='image/gif'
  '.ico'='image/x-icon'; '.txt'='text/plain; charset=utf-8'; '.csv'='text/csv; charset=utf-8'; '.pdf'='application/pdf'
}
function Send-Response($client, [int]$status, [string]$reason, [string]$contentType, [byte[]]$body, [bool]$headOnly) {
  $stream = $client.GetStream()
  $header = "HTTP/1.1 $status $reason`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
  $stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $headOnly -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}
try {
  $listener.Start(64)
  Write-Host ''
  Write-Host 'AirT v6 is available at http://127.0.0.1:8765/' -ForegroundColor Green
  Write-Host 'Keep this PowerShell window open. Press Ctrl+C to stop.' -ForegroundColor Gray
  while ($listener.Pending() -or $listener.Server.IsBound) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.NoDelay = $true
      $stream = $client.GetStream()
      $headerText = ''
      $tail = ''
      while ($headerText.Length -lt 16384) {
        $next = $stream.ReadByte()
        if ($next -lt 0) { break }
        $character = [char]$next
        $headerText += $character
        $tail = ([string]$tail + [string]$character)
        if ($tail.Length -gt 4) { $tail = $tail.Substring($tail.Length - 4) }
        if ($tail -eq "`r`n`r`n") { break }
      }
      $requestLine = ($headerText -split "`r?`n")[0]
      $parts = $requestLine -split ' '
      if ($parts.Length -lt 2 -or ($parts[0] -ne 'GET' -and $parts[0] -ne 'HEAD')) {
        $body = [System.Text.Encoding]::UTF8.GetBytes('Method not allowed')
        Send-Response $client 405 'Method Not Allowed' 'text/plain; charset=utf-8' $body ($parts.Length -gt 0 -and $parts[0] -eq 'HEAD')
        continue
      }
      $method = $parts[0]
      $pathPart = ($parts[1] -split '\?', 2)[0]
      $relative = [System.Uri]::UnescapeDataString($pathPart.TrimStart('/')).Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      if ([string]::IsNullOrWhiteSpace($relative)) { $relative = 'index.html' }
      $candidate = [System.IO.Path]::GetFullPath((Join-Path $root $relative))
      if (-not $candidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        $body = [System.Text.Encoding]::UTF8.GetBytes('Forbidden')
        Send-Response $client 403 'Forbidden' 'text/plain; charset=utf-8' $body ($method -eq 'HEAD')
        continue
      }
      if (Test-Path -LiteralPath $candidate -PathType Container) { $candidate = Join-Path $candidate 'index.html' }
      if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
        $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
        Send-Response $client 404 'Not Found' 'text/plain; charset=utf-8' $body ($method -eq 'HEAD')
        continue
      }
      $extension = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
      $contentType = if ($mime.ContainsKey($extension)) { $mime[$extension] } else { 'application/octet-stream' }
      $body = [System.IO.File]::ReadAllBytes($candidate)
      Send-Response $client 200 'OK' $contentType $body ($method -eq 'HEAD')
    } catch {
      Write-Host $_.Exception.Message -ForegroundColor Red
      try {
        $body = [System.Text.Encoding]::UTF8.GetBytes('Internal server error')
        Send-Response $client 500 'Internal Server Error' 'text/plain; charset=utf-8' $body $false
      } catch {}
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
