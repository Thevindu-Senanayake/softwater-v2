# Plain javac check of the contracts module: no classpath, JDK 21 API level.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path ([System.IO.Path]::GetTempPath()) ("contracts-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $out | Out-Null
try {
    Push-Location $here
    $files = Get-ChildItem -Recurse -Filter *.java -Path src | ForEach-Object { $_.FullName }
    & javac --release 21 '-Xlint:all,-serial' -d $out $files
    if ($LASTEXITCODE -ne 0) { throw "javac failed" }
    Write-Host "contracts: javac OK ($($files.Count) files)"
} finally {
    Pop-Location
    Remove-Item -Recurse -Force $out -ErrorAction SilentlyContinue
}
