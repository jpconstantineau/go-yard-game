using namespace System.Windows
using namespace System.Windows.Media
using namespace System.Windows.Media.Imaging

# Rebuild the checked-in ICO when the single-path menu logo changes.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
[xml]$mark = Get-Content -Raw (Join-Path $PSScriptRoot '../../frontend/src/mark.svg')
$rails = [Geometry]::Parse($mark.svg.path.d)
$gold = [Brush]$mark.svg.stroke
$background = [Brush]'#10191b'
$sizes = 16, 20, 24, 32, 40, 48, 64, 96, 128, 256
$images = foreach ($size in $sizes) {
    $visual = [DrawingVisual]::new()
    $ctx = $visual.RenderOpen()
    $ctx.PushTransform([ScaleTransform]::new($size / 56, $size / 56))
    $ctx.DrawRoundedRectangle($background, $null, [Rect]::new(0,0,56,56), 11, 11)
    $ctx.PushTransform([TranslateTransform]::new(4,8))
    $ctx.DrawGeometry($null, [Pen]::new($gold, [double]$mark.svg.'stroke-width'), $rails)
    $ctx.Pop()
    $ctx.Pop()
    $ctx.Close()
    $bitmap = [RenderTargetBitmap]::new($size, $size, 96, 96, [PixelFormats]::Pbgra32)
    $bitmap.Render($visual)
    $encoder = [PngBitmapEncoder]::new()
    $encoder.Frames.Add([BitmapFrame]::Create($bitmap))
    $stream = [IO.MemoryStream]::new()
    $encoder.Save($stream)
    ,$stream.ToArray()
    $stream.Dispose()
}

# ICONDIR, one ICONDIRENTRY per size, then the individual PNG frames.
$out = [IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PSScriptRoot 'Yardmaster.ico')))
try {
    $out.Write([uint16]0)
    $out.Write([uint16]1)
    $out.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $side = [byte]($sizes[$i] % 256)
        $out.Write([byte[]]($side, $side, 0, 0))
        $out.Write([uint16]1)
        $out.Write([uint16]32)
        $out.Write([int]$images[$i].Length)
        $out.Write([int]$offset)
        $offset += $images[$i].Length
    }
    foreach ($image in $images) { $out.Write([byte[]]$image) }
} finally {
    $out.Dispose()
}
