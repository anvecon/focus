# Regenerates store/appx/ (MSIX visual assets) from the 1024 px icon master.
# Usage: powershell -File scripts/store-assets.ps1 [-Brand <folder with app-1024.png and png/app-small-*.png>]
param([string]$Brand = (Join-Path $PSScriptRoot '..\..\_shared\brand\anvecon-focus'))
$Source = Join-Path $Brand 'app-1024.png'
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\store\appx'
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter *.png | Remove-Item
$src = [System.Drawing.Image]::FromFile((Resolve-Path $Source))

# name, width, height, icon size as a share of the height
function Save-Asset([string]$name, [int]$w, [int]$h, [double]$share) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'
  $g.Clear([System.Drawing.Color]::Transparent)
  $s = [int][Math]::Round($h * $share)
  $g.DrawImage($src, [int](($w - $s) / 2), [int](($h - $s) / 2), $s, $s)
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

# App list / taskbar icon: the tile fills the square (it has its own shape).
foreach ($scale in 100, 125, 150, 200, 400) {
  $px = [int](44 * $scale / 100); Save-Asset "Square44x44Logo.scale-$scale.png" $px $px 1.0
}
# 16-24 px use the small-size master (thicker ring, no faint track), copied as rendered.
foreach ($t in 16, 20, 24) {
  foreach ($suffix in '', '_altform-unplated', '_altform-lightunplated') {
    Copy-Item (Join-Path $Brand "png\app-small-$t.png") (Join-Path $out "Square44x44Logo.targetsize-$t$suffix.png")
  }
}
foreach ($t in 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256) {
  Save-Asset "Square44x44Logo.targetsize-$t.png" $t $t 1.0
  Save-Asset "Square44x44Logo.targetsize-${t}_altform-unplated.png" $t $t 1.0
  Save-Asset "Square44x44Logo.targetsize-${t}_altform-lightunplated.png" $t $t 1.0
}
foreach ($scale in 100, 200, 400) {
  $f = $scale / 100
  Save-Asset "StoreLogo.scale-$scale.png" ([int](50 * $f)) ([int](50 * $f)) 1.0
  Save-Asset "Square71x71Logo.scale-$scale.png" ([int](71 * $f)) ([int](71 * $f)) 0.7
  Save-Asset "Square150x150Logo.scale-$scale.png" ([int](150 * $f)) ([int](150 * $f)) 0.6
  Save-Asset "Wide310x150Logo.scale-$scale.png" ([int](310 * $f)) ([int](150 * $f)) 0.6
  Save-Asset "Square310x310Logo.scale-$scale.png" ([int](310 * $f)) ([int](310 * $f)) 0.5
}
$src.Dispose()
(Get-ChildItem $out -Filter *.png).Count
