# Windows PowerShell on the disposable, interactive GitHub-hosted runner.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:WALLET_BIN) {
    throw 'Run on a fresh hosted Windows CI worker only.'
}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$vault = Join-Path $env:LOCALAPPDATA 'com.github.tomeido.tomeiwallet\wallet.json'
if (Test-Path -LiteralPath $vault) { throw 'The test needs a clean wallet directory.' }
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP ('wallet-' + [guid]::NewGuid())
$initial = if ($env:WALLET_PREVIEW_BIN) { $env:WALLET_PREVIEW_BIN } else { $env:WALLET_BIN }
$app = Start-Process -FilePath $initial -PassThru

function Get-WalletElements {
    $app.Refresh()
    if ($app.HasExited) { throw "The wallet exited with code $($app.ExitCode)" }
    if ($app.MainWindowHandle -eq [IntPtr]::Zero) { return }
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
    $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
}

function Find-WalletElement([string]$type, [string]$label, [int]$index = 0) {
    $deadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 300
        $elements = @(Get-WalletElements)
        $matching = @($elements | Where-Object {
            $_.Current.ControlType.ProgrammaticName -eq "ControlType.$type" -and $_.Current.Name -match $label
        })
        if ($matching.Count -gt $index) { return $matching[$index] }
    } until ((Get-Date) -gt $deadline)
    Write-Host "Wallet window: $($app.MainWindowTitle), elements: $($elements.Count)"
    $elements | ForEach-Object {
        if (-not $_.Current.IsPassword) {
            Write-Host $_.Current.ControlType.ProgrammaticName $_.Current.AutomationId $_.Current.Name
        }
    }
    throw "Missing wallet control: $type $label"
}

function Set-WalletPassword([int]$index, [string]$secret) {
    $edit = Find-WalletElement 'Edit' '.*' $index
    $edit.SetFocus()
    try {
        $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($secret)
    } catch {
        [System.Windows.Forms.SendKeys]::SendWait($secret)
    }
}

function Invoke-WalletButton([string]$label) {
    $button = Find-WalletElement 'Button' $label
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

try {
    $secret = [guid]::NewGuid().ToString('N')
    Set-WalletPassword 0 $secret
    Set-WalletPassword 1 $secret
    Invoke-WalletButton '지갑 만들기'
    $owner = (Find-WalletElement 'Text' '^tomei1[a-z0-9]{58}$').Current.Name
    $data = Get-Content -LiteralPath $vault -Raw
    if (($data | ConvertFrom-Json).format -ne 'tomei.wallet.v1' -or $data.Contains($owner) -or $data.Contains($secret)) {
        throw 'Expected encrypted local wallet file'
    }
    if ($env:WALLET_PREVIEW_BIN) {
        $before = (Get-FileHash -LiteralPath $vault -Algorithm SHA256).Hash
        $null = $app.CloseMainWindow()
        if (-not $app.WaitForExit(10000)) { throw 'Preview did not exit' }
        $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP ('wallet-' + [guid]::NewGuid())
        $app = Start-Process -FilePath $env:WALLET_BIN -PassThru
        Set-WalletPassword 0 $secret
        Invoke-WalletButton '잠금 해제'
        $upgraded = (Find-WalletElement 'Text' '^tomei1[a-z0-9]{58}$').Current.Name
        if ($owner -ne $upgraded -or $before -ne (Get-FileHash -LiteralPath $vault -Algorithm SHA256).Hash) {
            throw 'Preview wallet changed on upgrade'
        }
        Write-Host 'PASS: Windows preview to installed app, unchanged vault and address'
    }
    Invoke-WalletButton '지갑 잠금'
    Set-WalletPassword 0 $secret
    Invoke-WalletButton '잠금 해제'
    $restored = (Find-WalletElement 'Text' '^tomei1[a-z0-9]{58}$').Current.Name
    if ($owner -ne $restored) { throw 'Address changed on unlock' }
    Write-Host 'PASS: installed Windows app, accessible controls, encrypted vault, lock and unlock'
} finally {
    if (-not $app.HasExited) { $app.Kill() }
}
