# Draws the app icon PNGs (same design as public/icons/icon.svg: a pitch outline on the game's
# background). Run again only if the design changes.
Add-Type -AssemblyName System.Drawing
foreach ($size in 192, 512) {
    $bmp = New-Object Drawing.Bitmap $size, $size
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.ScaleTransform($size / 108, $size / 108)
    $g.Clear([Drawing.Color]::FromArgb(0x10, 0x18, 0x20))
    $gold = [Drawing.Color]::FromArgb(0xF2, 0xB8, 0x4B)
    $pen = New-Object Drawing.Pen $gold, 3
    $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
    $g.DrawRectangle($pen, 36, 28, 36, 52)
    $g.DrawLine($pen, 36, 54, 72, 54)
    $g.DrawLines($pen, [Drawing.PointF[]]@((New-Object Drawing.PointF 46, 28), (New-Object Drawing.PointF 46, 35), (New-Object Drawing.PointF 62, 35), (New-Object Drawing.PointF 62, 28)))
    $g.DrawLines($pen, [Drawing.PointF[]]@((New-Object Drawing.PointF 46, 80), (New-Object Drawing.PointF 46, 73), (New-Object Drawing.PointF 62, 73), (New-Object Drawing.PointF 62, 80)))
    $g.DrawEllipse($pen, 47, 47, 14, 14)
    $g.FillEllipse((New-Object Drawing.SolidBrush $gold), 52.4, 52.4, 3.2, 3.2)
    $bmp.Save("$PSScriptRoot\..\public\icons\icon-$size.png", [Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}