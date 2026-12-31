param([Parameter(Mandatory = $true)][string]$RequestPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
$ProgressPreference = 'SilentlyContinue'
$HeldMutex = $null
try {
    $Request = Get-Content -LiteralPath $RequestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $Root = $PSScriptRoot
    $Tools = Join-Path $Root 'tools'
    $env:POE2_PATCH_ROOT = $Root
    $env:POE2_PATCH_RELEASE = '1'
    $env:PYTHONUTF8 = '1'
    $env:PYTHONUNBUFFERED = '1'
    . (Join-Path $Tools 'poe2_patch_common.ps1')
    $Root = ConvertTo-Poe2LongPath -Path $Root
    $Tools = Join-Path $Root 'tools'
    $env:POE2_PATCH_ROOT = $Root
    . (Join-Path $Tools 'poe_patch_profiles.ps1')
    function Client($Candidate) {
        return [pscustomobject]@{
            gameVersion = 'poe2'
            path = $Candidate.Path
            displayName = $Candidate.InstallInfo.DisplayName
            installKind = $Candidate.InstallInfo.InstallKind
            isChina = [bool]$Candidate.InstallInfo.IsChina
            language = $Candidate.InstallInfo.LanguageName
        }
    }
    switch ($Request.action) {
        'discover' {
            $Result = @(Get-PoePatchGameDirectoryCandidates -GameVersion 'poe2' -PreferredRoot $Request.preferredRoot | ForEach-Object { Client $_ })
        }
        'inspect' {
            $Result = Client (Resolve-PoePatchManualSelection -RequestedGameVersion 'poe2' -Path $Request.directory -Poe1LanguageMode 'auto')
        }
        'leagues' {
            $Result = @(Get-PoePatchLeagueOptions -GameVersion 'poe2' -China:([bool]$Request.china) -TimeoutSeconds 10 -ForceRefresh:($Request.forceRefresh -ne $false))
        }
        'run' {
            $r = $Request.request
            if ($r.gameVersion -and $r.gameVersion -ne 'poe2') { throw '仅支持 Path of Exile 2 客户端。' }
            $Candidate = Resolve-PoePatchManualSelection -RequestedGameVersion 'poe2' -Path $r.gameDirectory -Poe1LanguageMode 'auto'
            if ($Request.expectedKind -and $Request.expectedKind -ne $Candidate.InstallInfo.InstallKind) { throw '客户端类型已变化，请重新手动更新。' }
            $Running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
                if ($_.ProcessName -like 'PathOfExile*') {
                    Test-PoePatchProcessForRoot -Process $_ -GameRoot $Candidate.Path
                }
                elseif ($_.ProcessName -eq 'Client') {
                    if (Test-PoePatchProcessExited -Process $_) { $false }
                    else {
                        try {
                            $Image = $_.Path
                            $Image -match '^[a-zA-Z]:[\\/]' -and
                                [IO.Path]::GetFullPath($Image).StartsWith(([IO.Path]::GetFullPath($Candidate.Path).TrimEnd('\', '/') + '\'), [StringComparison]::OrdinalIgnoreCase) -and
                                -not (Test-PoePatchProcessExited -Process $_)
                        } catch { $false }
                    }
                }
                else { $false }
            })
            if ($Running.Count -gt 0) {
                if ($Request.automatic) { Write-Output '当前游戏正在运行，已跳过本轮自动更新。'; exit 2 }
                throw '检测到当前游戏正在运行，请关闭游戏后再执行。'
            }
            $Arguments = @{}
            foreach ($Property in $Request.arguments.PSObject.Properties) { $Arguments[$Property.Name] = $Property.Value }
            if ($Request.automatic -and $r.operation -eq 'update') {
                try { $HeldMutex = Enter-Poe2GameDirectoryMutex -Poe2Dir $Candidate.Path }
                catch { Write-Output '同一游戏目录已有更新任务，已跳过本轮自动更新。'; exit 2 }
                $Arguments.SkipGameDirectoryMutex = $true
            }
            $AllowedScripts = @('update_price_patch.ps1', 'restore_price_patch.ps1')
            if ($Request.script -notin $AllowedScripts) { throw '无效脚本。' }
            $global:LASTEXITCODE = 0
            & (Join-Path $Tools $Request.script) @Arguments
            exit $LASTEXITCODE
        }
        default { throw '无效后台动作。' }
    }
    Write-Output ('__POE_RESULT__' + (ConvertTo-Json -InputObject $Result -Depth 10 -Compress))
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    if ($null -ne $HeldMutex) {
        try { $HeldMutex.ReleaseMutex() } catch { }
        $HeldMutex.Dispose()
    }
}
