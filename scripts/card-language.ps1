# Card language scan and fix. Asks for the database address with hidden input,
# keeps it only in this process and never prints it.
#   scan     read only, writes the CSV of mismatches
#   dry-run  read only, says what the fix would change
#   apply    writes; asks for the backup branch name and the confirmation phrase
param(
  [Parameter(Mandatory = $true)][ValidateSet("scan", "dry-run", "apply")][string]$Mode,
  [string]$Csv = "C:\CGitHub\_onizleme\kart-dili\uyusmayanlar.csv"
)

Set-Location (Split-Path $PSScriptRoot -Parent)
$secret = Read-Host "Veritabani baglanti adresi (gizli)" -AsSecureString
try {
  $env:CARD_LANGUAGE_DB_URL = (New-Object System.Net.NetworkCredential("", $secret)).Password
  if ($Mode -eq "scan") {
    npx tsx scripts/card-language-scan.ts $Csv
  }
  elseif ($Mode -eq "dry-run") {
    npx tsx scripts/card-language-fix.ts $Csv
  }
  else {
    $env:CARD_LANGUAGE_BACKUP_BRANCH = Read-Host "Bu calisma icin actigin Neon yedek branch adi"
    $env:CARD_LANGUAGE_CONFIRM = Read-Host "Onay ifadesi (DILLERI-DUZELT <satir sayisi>)"
    npx tsx scripts/card-language-fix.ts $Csv --apply
  }
}
finally {
  Remove-Item Env:CARD_LANGUAGE_DB_URL, Env:CARD_LANGUAGE_BACKUP_BRANCH, Env:CARD_LANGUAGE_CONFIRM -ErrorAction SilentlyContinue
}
