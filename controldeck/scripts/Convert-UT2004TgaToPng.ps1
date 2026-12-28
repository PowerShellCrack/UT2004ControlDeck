param([Parameter(Mandatory=$true)][string]$Source,[Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$bytes=[IO.File]::ReadAllBytes($Source)
if($bytes.Length -lt 18){throw 'Invalid TGA header.'}
$width=[BitConverter]::ToUInt16($bytes,12)
$height=[BitConverter]::ToUInt16($bytes,14)
$depth=$bytes[16]
$type=$bytes[2]
if($width -lt 1 -or $height -lt 1 -or $width -gt 4096 -or $height -gt 4096 -or $depth -notin @(24,32) -or $type -notin @(2,10)){throw 'Only 24-bit or 32-bit RGB TGA images are supported.'}
$offset=18+$bytes[0]
if($bytes[1] -ne 0){$offset += [BitConverter]::ToUInt16($bytes,5)*[Math]::Ceiling($bytes[7]/8)}
$pixelBytes=[int]($depth/8)
$pixels=[byte[]]::new($width*$height*4)
$index=0
function Copy-Pixel($pixelOffset) {
    $row=[Math]::Floor($index/$width)
    $column=$index%$width
    if(($bytes[17] -band 32) -eq 0){$row=$height-1-$row}
    $target=($row*$width+$column)*4
    $pixels[$target]=$bytes[$pixelOffset]
    $pixels[$target+1]=$bytes[$pixelOffset+1]
    $pixels[$target+2]=$bytes[$pixelOffset+2]
    $pixels[$target+3]=if($pixelBytes -eq 4){$bytes[$pixelOffset+3]}else{255}
    $script:index++
}
while($index -lt $width*$height){
    if($offset -ge $bytes.Length){throw 'Truncated TGA pixel data.'}
    if($type -eq 2){Copy-Pixel $offset;$offset += $pixelBytes;continue}
    $packet=$bytes[$offset++]
    $count=($packet -band 127)+1
    if($index+$count -gt $width*$height){throw 'Invalid TGA pixel count.'}
    if($packet -band 128){
        if($offset+$pixelBytes -gt $bytes.Length){throw 'Truncated TGA run.'}
        for($i=0;$i -lt $count;$i++){Copy-Pixel $offset}
        $offset += $pixelBytes
    }else{
        if($offset+($count*$pixelBytes) -gt $bytes.Length){throw 'Truncated TGA pixels.'}
        for($i=0;$i -lt $count;$i++){Copy-Pixel $offset;$offset += $pixelBytes}
    }
}
$bitmap=[Drawing.Bitmap]::new($width,$height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
try{
    $rect=[Drawing.Rectangle]::new(0,0,$width,$height)
    $data=$bitmap.LockBits($rect,[Drawing.Imaging.ImageLockMode]::WriteOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try{[Runtime.InteropServices.Marshal]::Copy($pixels,0,$data.Scan0,$pixels.Length)}finally{$bitmap.UnlockBits($data)}
    $parent=Split-Path $Destination -Parent
    if($parent -and -not(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null}
    $bitmap.Save($Destination,[Drawing.Imaging.ImageFormat]::Png)
}finally{$bitmap.Dispose()}
