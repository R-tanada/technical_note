$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$root = (Get-Location).Path
$runtime = Join-Path $root '.runtime'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Install-LocalTool($name, $url, $hash, $exe) {
    $dest = Join-Path $runtime $name
    $binary = Join-Path $dest $exe
    if (!(Test-Path -LiteralPath $binary -PathType Leaf)) {
        $stage = Join-Path $runtime ([guid]::NewGuid().ToString())
        $zip = "$stage.zip"
        try {
            Write-Host "Downloading $name ..."
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip
            $sha = [Security.Cryptography.SHA256]::Create()
            $stream = [IO.File]::OpenRead($zip)
            try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
            finally { $stream.Dispose(); $sha.Dispose() }
            if ($actual -ne $hash) {
                throw "Checksum mismatch for $name"
            }
            [IO.Compression.ZipFile]::ExtractToDirectory($zip, $stage)
            if (!(Test-Path -LiteralPath (Join-Path $stage $exe))) { throw "Missing $exe" }
            [IO.Directory]::Move($stage, $dest)
        } finally {
            if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip }
            if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
        }
    }
    return $binary
}

if (Get-Process -Name 'Technical Notes' -ErrorAction SilentlyContinue) {
    throw 'Close Technical Notes before running Setup.'
}
[void][IO.Directory]::CreateDirectory($runtime)
$python = Install-LocalTool 'python-3.12.10' 'https://api.nuget.org/v3-flatcontainer/python/3.12.10/python.3.12.10.nupkg' '0EB85C2DFCCCCF1B17352DE4C397F69194035B7D37149EACC16F1147D93DE3B8' 'tools\python.exe'
$node = Install-LocalTool 'node-24.24.0' 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc' 'node-v24.24.0-win-x64\node.exe'
$env:Path = "$(Split-Path $node);$(Split-Path $python);$env:Path"
$env:PYTHONHOME = $null
$env:PYTHONPATH = $null
$env:PYTHONNOUSERSITE = '1'
$env:TN_PYTHON = $python
& '.\Build Technical Notes.bat' --local
exit $LASTEXITCODE
