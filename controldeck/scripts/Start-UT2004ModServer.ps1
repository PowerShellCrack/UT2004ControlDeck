[CmdletBinding()]
param(
    [ValidateSet('Deathmatch', 'Oddball', 'TeamOddball', 'MultiOddball', 'Overload', 'MultiOverload', 'OneFlag', 'Duel')]
    [string]$Mode = 'Deathmatch',
    [string]$Map,
    [switch]$UseUC2,
    [switch]$UseElite,
    [switch]$NoMutators
)

$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'Run-UT2004ModProfile.ps1') @PSBoundParameters