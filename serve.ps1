param(
  [int]$Port = 8765
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)

try {
  $Listener.Start()
} catch {
  Write-Error "Não foi possível iniciar o servidor em $Prefix : $_"
  exit 1
}

Write-Host "TRSheet servidor local rodando em $Prefix"
Write-Host "Diretorio: $Root"
Write-Host "Pressione Ctrl+C para encerrar."

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".ico"  = "image/x-icon"
  ".txt"  = "text/plain; charset=utf-8"
  ".md"   = "text/markdown; charset=utf-8"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Request = $Context.Request
    $Response = $Context.Response

    $RelPath = [System.Uri]::UnescapeDataString($Request.Url.AbsolutePath.TrimStart('/'))
    if ([string]::IsNullOrWhiteSpace($RelPath)) {
      $RelPath = "index.html"
    }

    # Prevent directory traversal
    $SafeRelPath = $RelPath -replace '\.\.', ''
    $FullPath = Join-Path $Root ($SafeRelPath -replace '/', '\')

    if ((Test-Path $FullPath) -and -not (Get-Item $FullPath).PSIsContainer) {
      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
      $Response.StatusCode = 200
      $Response.ContentType = $ContentType
      $Response.Headers.Add("Cache-Control", "no-cache")
      $Response.ContentLength64 = $Bytes.Length
      $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } else {
      $Response.StatusCode = 404
      $Msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $RelPath")
      $Response.ContentType = "text/plain; charset=utf-8"
      $Response.ContentLength64 = $Msg.Length
      $Response.OutputStream.Write($Msg, 0, $Msg.Length)
    }

    $Response.OutputStream.Close()
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
