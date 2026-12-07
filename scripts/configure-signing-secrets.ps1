param(
  [Parameter(Mandatory=$true)][string]$KeystorePath,
  [Parameter(Mandatory=$true)][string]$KeyAlias
)
$ErrorActionPreference = 'Stop'
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'GitHub CLI (gh) نصب نیست.' }
if (-not (Test-Path -LiteralPath $KeystorePath)) { throw 'فایل keystore پیدا نشد.' }
function Secure-ToPlain([Security.SecureString]$Value) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
$store = Secure-ToPlain (Read-Host 'Keystore store password' -AsSecureString)
$key = Secure-ToPlain (Read-Host 'Private key password' -AsSecureString)
$bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $KeystorePath))
$b64 = [Convert]::ToBase64String($bytes)
$b64 | gh secret set ANDROID_KEYSTORE_BASE64 --repo hazhanhasani/solidlayer-sms
$store | gh secret set ANDROID_KEYSTORE_PASSWORD --repo hazhanhasani/solidlayer-sms
$KeyAlias | gh secret set ANDROID_KEY_ALIAS --repo hazhanhasani/solidlayer-sms
$key | gh secret set ANDROID_KEY_PASSWORD --repo hazhanhasani/solidlayer-sms
$store=$null; $key=$null; $b64=$null; $bytes=$null
Write-Host 'چهار GitHub Actions Secret با موفقیت ثبت شدند.' -ForegroundColor Green
