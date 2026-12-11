param([string]$InputPath, [string]$ControlPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$data = [IO.File]::ReadAllText($InputPath) | ConvertFrom-Json
function Draw-Side($page, [int]$frame = -1) {
    $height = [Console]::WindowHeight
    $width = [Console]::WindowWidth
    if ($width -lt 140) {
        [Console]::Write(([char]27) + '[2J' + ([char]27) + '[HWaiting for a wide disposable terminal')
        return
    }
    $leftWidth = [int][Math]::Floor(($width - 1) * 0.62)
    $rightWidth = $width - $leftWidth - 1
    $left = @($page.parent)
    $right = @($page.child)
    $output = New-Object Text.StringBuilder
    [void]$output.Append(([char]27) + '[2J' + ([char]27) + '[H')
    for ($row = 0; $row -lt $height; $row++) {
        $a = if ($row -lt $left.Count) { [string]$left[$row] } else { '' }
        $b = if ($row -eq 0) { [string]$data.header } elseif ($row - 1 -lt $right.Count) { [string]$right[$row - 1] } else { '' }
        if ($row -eq $height - 3) { $a = [string]$data.mainPrompt; $b = [string]$data.sidePrompt }
        if ($row -eq $height - 1) { $a = '  GPT main model status'; $b = '  GPT side model status' }
        if ($frame -ge 0 -and $row -eq $height - 4) { $a = [string]$data.working + ' (' + $frame + 's)'; $b = $a }
        if ($phase -eq 'middle' -and $row -eq $height - 5) { $b = '      New activity ' + [char]0x00B7 + ' ' + [char]0x2193 + ' Back to bottom ' + [char]0x00B7 + ' esc' }
        if ($a.Length -gt $leftWidth -or $b.Length -gt $rightWidth) { throw 'Fixture content exceeds its independent application column' }
        [void]$output.Append($a.PadRight($leftWidth)).Append([char]0x2502).Append($b.PadRight($rightWidth))
        if ($row -lt $height - 1) { [void]$output.Append("`r`n") }
    }
    [Console]::Write($output.ToString())
}
$last = ''
while ($true) {
    try { $phase = [IO.File]::ReadAllText($ControlPath).Trim() } catch [IO.IOException] { Start-Sleep -Milliseconds 20; continue }
    if ($phase -eq 'exit') { break }
    if ($phase -ne $last) {
        if ($phase -eq 'redraw-working') {
            for ($i=0;$i -lt 45;$i++) { Draw-Side $data.normal $i; Start-Sleep -Milliseconds 160 }
        } elseif ($phase -eq 'closed') {
            [Console]::Write(([char]27) + '[3J' + ([char]27) + '[2J' + ([char]27) + '[H' + [string]$data.closed)
        } else { Draw-Side $data.$phase }
        [IO.File]::WriteAllText($ControlPath + '.ready', $phase)
        $last = $phase
    }
    Start-Sleep -Milliseconds 20
}
