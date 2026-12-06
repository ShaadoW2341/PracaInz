param(
    [Parameter(Mandatory)][string]$Username,
    [Parameter(Mandatory)][securestring]$Password,
    [ValidateRange(2000,2100)][int]$Year = (Get-Date).Year,
    [ValidateSet('http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8080','http://localhost:8080')]
    [string]$BaseUrl = 'http://127.0.0.1:5173'
)

$ErrorActionPreference = 'Stop'
$session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
$map = $null
$created = $false
$loggedIn = $false
$mapName = "DEMO - Sezon $Year"
$description = 'Dane demonstracyjne MycoMap. Wpisy i wspolrzedne sa syntetyczne; nie przedstawiaja rzeczywistych znalezisk. Zestaw: sezon-v1.'

function Send-DemoRequest([string]$Method, [string]$Path, $Body) {
    $csrf = Invoke-RestMethod "$BaseUrl/api/auth/csrf" -WebSession $session
    $headers = @{}
    $headers[$csrf.headerName] = $csrf.token
    $arguments = @{ Uri="$BaseUrl$Path"; Method=$Method; WebSession=$session; Headers=$headers; TimeoutSec=20 }
    if ($null -ne $Body) {
        $arguments.ContentType = 'application/json; charset=utf-8'
        $arguments.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Compress))
    }
    Invoke-RestMethod @arguments
}

if ($Year -gt (Get-Date).Year) { throw 'Dane demonstracyjne nie moga pochodzic z przyszlego roku.' }
try {
    $credential = [pscredential]::new($Username, $Password)
    $null = Send-DemoRequest POST '/api/auth/login' @{username=$Username; password=$credential.GetNetworkCredential().Password}
    $credential = $null
    $loggedIn = $true
    $page = 0
    do {
        $maps = Invoke-RestMethod "$BaseUrl/api/maps?page=$page&size=50" -WebSession $session
        $existing = @($maps.items | Where-Object { $_.name -eq $mapName })
        if ($existing.Count -gt 0) {
            if ($existing.Count -ne 1 -or $existing[0].description -ne $description) { throw 'Mapa o tej nazwie juz istnieje i nie nalezy do tego zestawu demo. Nie zmieniono jej.' }
            Write-Output "Mapa '$mapName' juz istnieje. Nie dodano duplikatow."
            return
        }
        $page++
    } while ($page * 50 -lt $maps.total)

    $activeSpecies = @(Invoke-RestMethod "$BaseUrl/api/species" -WebSession $session)
    $speciesIds = @(2,3,4,8,9,1 | Where-Object { $_ -in $activeSpecies.id })
    if ($speciesIds.Count -eq 0) { throw 'Brak aktywnych gatunkow do utworzenia danych demo.' }
    # Trzy grupy punktow i nierowny rozklad sezonowy pozwalaja pokazac ranking, klastry i heatmape.
    $clusters = @(@{lat=52.69;lon=23.81},@{lat=52.73;lon=23.87},@{lat=52.76;lon=23.94})
    $monthlyCounts = @(2,3,5,8,12,6)
    $records = @()
    for ($monthIndex=0; $monthIndex -lt $monthlyCounts.Count; $monthIndex++) {
        for ($index=0; $index -lt $monthlyCounts[$monthIndex]; $index++) {
            $date = [datetime]::new($Year,5+$monthIndex,2+2*$index)
            if ($date.Date -gt (Get-Date).Date) { continue }
            $number = $records.Count
            $cluster = $clusters[$number % $clusters.Count]
            $species = $speciesIds[(@(0,0,0,1,1,2,3,4,5)[$number % 9]) % $speciesIds.Count]
            $records += @{
                speciesId=$species; quantity=1+($number*3 % 12); observedOn=$date.ToString('yyyy-MM-dd');
                description='Przykladowy wpis demonstracyjny. Lokalizacja i liczba sztuk sa fikcyjne.';
                latitude=[math]::Round($cluster.lat + (($number % 5)-2)*0.0013,6);
                longitude=[math]::Round($cluster.lon + (($number % 7)-3)*0.0017,6)
            }
        }
    }
    if ($records.Count -eq 0) { throw 'Dla tego roku nie ma jeszcze dat w sezonie maj-pazdziernik. Wybierz poprzedni rok.' }
    $map = Send-DemoRequest POST '/api/maps' @{name=$mapName; description=$description}
    $created = $true
    foreach ($record in $records) { $null = Send-DemoRequest POST "/api/maps/$($map.id)/observations" $record }
    Write-Output "Utworzono '$mapName': $($records.Count) obserwacji. Pozostale mapy sa bez zmian."
    Write-Output "$BaseUrl/app/maps/$($map.id)/analytics"
} catch {
    if ($created) {
        try { $null = Send-DemoRequest DELETE "/api/maps/$($map.id)" $null }
        catch { Write-Warning "Nie udalo sie wycofac niepelnej mapy demo: $($map.id). Sprawdz ja przed ponowieniem." }
    }
    throw
} finally {
    if ($loggedIn) { try { $null = Send-DemoRequest POST '/api/auth/logout' $null } catch { Write-Warning 'Nie udalo sie zamknac sesji skryptu; wygasnie automatycznie.' } }
}
