"""Run installer helpers with synthetic commands, never the installation itself."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SETUP = ROOT / 'setup.ps1'


def ps_literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def probe(shell, tmp_path, body):
    executable = shutil.which(shell)
    if not executable:
        pytest.skip(f'{shell} is unavailable')
    source = SETUP.read_text(encoding='utf-8-sig')
    prefix = source[:source.index('# Write-Host "`nEasel · Windows 安装向导"')]
    script = tmp_path / 'installer-probe.ps1'
    script.write_text(prefix + '\n$script:CurrentStepIndex=$null\n'
                      '[Console]::OutputEncoding=[Text.Encoding]::UTF8\n'
                      '$OutputEncoding=[Console]::OutputEncoding\n' + body, encoding='utf-8-sig')
    result = subprocess.run([executable, '-NoLogo', '-NoProfile', '-NonInteractive',
                             '-ExecutionPolicy', 'Bypass', '-File', str(script)],
                            capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    lines = [line[5:] for line in result.stdout.splitlines() if line.startswith('JSON:')]
    assert len(lines) == 1, result.stdout + result.stderr
    return json.loads(lines[0])


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_capture_preserves_native_argv_and_exit_code(shell, tmp_path):
    args = ['', 'space value', 'quote"inside', 'path with space\\', 'a\\\\"b', '中文', 'literal $(x)&%PATH%']
    code = 'import json,sys;print(json.dumps(sys.argv[1:],ensure_ascii=False));sys.stderr.write("stderr-marker");sys.exit(7)'
    command = '@(' + ','.join(ps_literal(x) for x in ['-c', code, *args]) + ')'
    result = probe(shell, tmp_path, f'''
$script:TuiEnabled=$true
function Update-TuiDetailsFromKeys {{ return $false }}
$r=Invoke-TuiProcessCapture {ps_literal(sys.executable)} {command}
Write-Output ('JSON:' + (ConvertTo-Json -InputObject $r -Depth 8 -Compress))
''')
    assert result['Code'] == 7 and result['Ok'] is False
    assert json.loads(result['Stdout']) == args
    assert result['Stderr'] == 'stderr-marker'


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_capture_drains_both_streams_before_writing_stdin(shell, tmp_path):
    code = 'import sys;sys.stdout.write("o"*100000);sys.stdout.flush();sys.stderr.write("e"*100000);sys.stderr.flush();value=sys.stdin.read();print("stdin="+value)'
    result = probe(shell, tmp_path, f'''
$script:TuiEnabled=$true
function Update-TuiDetailsFromKeys {{ return $false }}
$r=Invoke-TuiProcessCapture {ps_literal(sys.executable)} @('-c',{ps_literal(code)}) 'input-marker'
Write-Output ('JSON:' + (ConvertTo-Json -InputObject @{{ok=$r.Ok;tail=$r.Stdout.Substring(100000);err=$r.Stderr.Length}} -Compress))
''')
    assert result['ok'] is True and result['err'] == 100000
    assert result['tail'].replace('\r\n', '\n') == 'stdin=input-marker\n'


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_progress_preserves_logs_for_success_failure_and_retry(shell, tmp_path):
    code = 'import os,sys;print("cwd="+os.getcwd());print("stdout-marker 中文");sys.stderr.write("stderr-marker 中文");sys.exit(int(sys.argv[1]))'
    result = probe(shell, tmp_path, f'''
$script:TuiEnabled=$true
function Update-TuiDetailsFromKeys {{ return $false }}
$script:InstallLogDir={ps_literal(tmp_path / 'logs')}
$passed=Invoke-WithProgress 'same label' {ps_literal(sys.executable)} @('-c',{ps_literal(code)},'0') {ps_literal(tmp_path)}
$failed=Invoke-WithProgress 'same label' {ps_literal(sys.executable)} @('-c',{ps_literal(code)},'3') {ps_literal(tmp_path)}
$files=@(Get-ChildItem $script:InstallLogDir)
Write-Output ('JSON:' + (ConvertTo-Json -InputObject @{{passed=$passed;failed=$failed;files=@($files.FullName);decoded=@($files | ForEach-Object {{[string]::Join("`n", [string[]]@(Read-InstallLogTail $_.FullName))}})}} -Compress))
''')
    assert result['passed'] is True and result['failed'] is False
    assert len(result['files']) == 4
    assert all('中文' in value for value in result['decoded'])
    for name in result['files']:
        text = Path(name).read_text(encoding='utf-8')
        assert ('stderr-marker' in text) if '.err.' in name else ('stdout-marker' in text and str(tmp_path) in text)


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_capture_failure_cleans_up_started_process(shell, tmp_path):
    pid_file = tmp_path / 'pid'
    code = f'import os,time;from pathlib import Path;Path({str(pid_file)!r}).write_text(str(os.getpid()));time.sleep(30)'
    result = probe(shell, tmp_path, f'''
$script:TuiEnabled=$true
$script:CurrentStepIndex='1/8'
function Update-TuiDetailsFromKeys {{
    $end=(Get-Date).AddSeconds(3)
    while (-not (Test-Path {ps_literal(pid_file)}) -and (Get-Date) -lt $end) {{ Start-Sleep -Milliseconds 20 }}
    throw 'synthetic cancellation'
}}
try {{ $null=Invoke-TuiProcessCapture {ps_literal(sys.executable)} @('-c',{ps_literal(code)}) }} catch {{}}
$alive=$false
if (Test-Path {ps_literal(pid_file)}) {{ $alive=($null -ne (Get-Process -Id ([int](Get-Content {ps_literal(pid_file)})) -ErrorAction SilentlyContinue)) }}
Write-Output ('JSON:' + (ConvertTo-Json -InputObject @{{alive=$alive}} -Compress))
''')
    assert pid_file.exists(), 'the synthetic command must have started'
    assert result['alive'] is False


@pytest.mark.skipif(os.name != 'nt', reason='Windows native command shim')
@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_capture_executes_windows_cmd_shim(shell, tmp_path):
    shim = tmp_path / 'shim with spaces.cmd'
    shim.write_text('@echo off\r\necho shim-marker\r\nexit /b 7\r\n', encoding='ascii')
    result = probe(shell, tmp_path, f'''
$script:TuiEnabled=$true
function Update-TuiDetailsFromKeys {{ return $false }}
$r=Invoke-TuiProcessCapture {ps_literal(shim)} @('argument with spaces')
Write-Output ('JSON:' + (ConvertTo-Json -InputObject $r -Compress))
''')
    assert result['Code'] == 7 and result['Ok'] is False
    assert 'shim-marker' in result['Stdout']


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_ci_forces_plain_tui_and_report_keeps_failure(shell, tmp_path):
    result = probe(shell, tmp_path, f'''
$env:CI='true'
Initialize-Tui
$script:InstallReportPath={ps_literal(tmp_path / 'report.json')}
Write-InstallReport 'synthetic failure'
$r=Get-Content $script:InstallReportPath -Raw -Encoding UTF8 | ConvertFrom-Json
Write-Output ('JSON:' + (ConvertTo-Json -InputObject @{{tui=$script:TuiEnabled;fatal=$r.fatal}} -Compress))
''')
    assert result == {'tui': False, 'fatal': 'synthetic failure'}


@pytest.mark.parametrize('shell', ['powershell', 'pwsh'])
def test_gateway_wait_stops_on_elapsed_budget(shell, tmp_path):
    executable = shutil.which(shell)
    if not executable:
        pytest.skip(f'{shell} is unavailable')
    source = (ROOT / 'scripts/gateway.ps1').read_text(encoding='utf-8-sig')
    start = source.index('        $ready = $false', source.index("    'start' {"))
    end = source.index('        if ($ready) {', start)
    code = source[start:end]
    script = tmp_path / 'gateway-budget.ps1'
    script.write_text("$GatewayStartTimeoutSec=1\n"
                      "function Test-Gateway { Start-Sleep -Milliseconds 700; return $false }\n"
                      "$total=[Diagnostics.Stopwatch]::StartNew()\n" + code +
                      "\nWrite-Output ('JSON:' + (ConvertTo-Json -InputObject @{seconds=$total.Elapsed.TotalSeconds;ready=$ready} -Compress))\n",
                      encoding='utf-8-sig')
    result = subprocess.run([executable, '-NoProfile', '-NonInteractive', '-File', str(script)],
                            capture_output=True, text=True, timeout=10)
    assert result.returncode == 0, result.stdout + result.stderr
    value = json.loads(next(line[5:] for line in result.stdout.splitlines() if line.startswith('JSON:')))
    assert value['ready'] is False and value['seconds'] < 2
