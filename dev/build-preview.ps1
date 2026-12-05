# Builds local previews of template.html with the made-up data in mock.js, one file per state, into dev/out/.
# Open them in a browser (or Claude's browser pane); outside claude.ai there is no real database or connector.
# The mock goes in just before the template's </head>, so it's ready before the page's own script runs.
# Each file is plain ASCII, because the browser pane opens local files as static snapshots that drop the
# query string and mangle non-ASCII text.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $PSScriptRoot 'out'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$template = Get-Content -Raw -Encoding utf8 (Join-Path $root 'template.html')
$mock = Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot 'mock.js')

# The page's footer names the plugin version it was built from, so the two must match.
$plugin = (Get-Content -Raw -Encoding utf8 (Join-Path $root '.claude-plugin/plugin.json') | ConvertFrom-Json).version
$pageVersion = [regex]::Match($template, 'id="page-version">([^<]+)<').Groups[1].Value
if ($pageVersion -ne $plugin) { throw "template.html says version '$pageVersion' but plugin.json says '$plugin'; make them match." }
# The template is a whole page, which is what the publish tools need.
$headEnd = $template.IndexOf('</head>')
if (-not $template.StartsWith('<!DOCTYPE html>') -or $headEnd -lt 0) { throw "template.html must be a whole page: <!DOCTYPE html> first, and a <head>." }

function Build($name, $state, $theme) {
  $themeLine = if ($theme) { " document.documentElement.dataset.theme = '$theme';" } else { '' }
  $scripts = "<script>window.__previewState = '$state';$themeLine</script>`n<script>`n" + $mock + "</script>`n"
  $all = $template.Insert($headEnd, $scripts)
  $sb = New-Object System.Text.StringBuilder
  foreach ($c in $all.ToCharArray()) {
    if ([int]$c -gt 127) { [void]$sb.Append(('\u{0:x4}' -f [int]$c)) } else { [void]$sb.Append($c) }
  }
  $path = Join-Path $out "$name.html"
  [System.IO.File]::WriteAllText($path, $sb.ToString(), (New-Object System.Text.UTF8Encoding $false))
  $path
}

Build 'full' 'full' $null
Build 'full-dark' 'full' 'dark'
Build 'no-refresh' 'none' $null
Build 'empty-dark' 'empty' 'dark'
Build 'old-tabs' 'oldtabs' $null
Build 'no-schedule' 'noschedule' $null
Build 'legacy-hide' 'legacyhide' $null
Build 'stale' 'stale' $null
Build 'stale-fail' 'stalefail' $null
Build 'nothing-missed' 'nothingmissed' $null
Build 'drops' 'drops' $null
Build 'drops-dark' 'drops' 'dark'
