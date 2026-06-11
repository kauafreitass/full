Add-Type -AssemblyName System.Drawing

foreach ($s in @(16, 48, 128)) {
    $bmp = New-Object System.Drawing.Bitmap($s, $s)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::FromArgb(255, 230, 0))
    
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(45, 50, 119))
    $r = [int]($s * 0.25)
    $cx = [int](($s / 2) - $r)
    $d = [int]($r * 2)
    $g.FillEllipse($brush, $cx, $cx, $d, $d)
    
    $brush.Dispose()
    $g.Dispose()
    
    $path = "c:\Users\Carlos\Herd\full\icons\icon$s.png"
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Created $path"
}

Write-Host "All icons created."
