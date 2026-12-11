# swagger-scenario-runner

Bir Swagger / OpenAPI adresi verildiğinde, servislerin test senaryolarını **otomatik üreten**, bu senaryoları **çalıştıran** ve sonucu **request/response detaylarıyla birlikte HTML rapor** olarak sunan TypeScript aracı.

> Bu sürümde senaryolar kural tabanlı üretilir, LLM veya ücretli bir API anahtarı gerekmez.

## Özellikler

- Swagger 2.0 ve OpenAPI 3.x desteği (`$ref` referansları otomatik çözülür)
- Her endpoint için otomatik senaryo üretimi (pozitif ve negatif)
- Senaryoları JSON dosyası olarak saklama (`scenarios/`)
- HTTP isteklerini çalıştırıp durum kodu, yanıt süresi ve alan kontrollerini doğrulama
- Rapor: toplam senaryo, PASS/FAIL sayıları, her senaryonun request ve response bilgisi
- Raporda `Authorization`, `Cookie`, `X-Api-Key` header'ları maskelenir
- Rapor üzerinde durum filtresi (Tümü / Pass / Fail) ve senaryo arama
- JSON rapor çıktısı (başka araçlara aktarmak için)

## Nasıl çalışır?

```
Swagger URL
    │
    ▼
swagger.ts    → spec'i indirir, $ref'leri açar, base URL'i bulur
    │
    ▼
generator.ts  → her endpoint için senaryo nesneleri üretir
    │
    ▼
runner.ts     → her senaryoyu HTTP ile çalıştırır, sonuçları toplar
    │
    ▼
report.ts     → HTML ve JSON rapor yazar (reports/)
```

## Gereksinimler

- Node.js 18 veya üzeri
- npm

## Kurulum

```bash
git clone https://github.com/<kullanici-adi>/swagger-scenario-runner.git
cd swagger-scenario-runner
npm install
```

## Kullanım

```bash
npm run demo -- <swagger-url>
```

Örnek (herkese açık Petstore demo API'si):

```bash
npm run demo -- https://petstore3.swagger.io/api/v3/openapi.json
```

Test edilen API kimlik doğrulama istiyorsa token'ı ortam değişkeniyle ver:

```bash
API_TOKEN=xxx npm run demo -- https://api.ornek.com/swagger/v1/swagger.json
```

Koşum bittiğinde raporu aç:

```bash
open reports/latest.html
```

## Üretilen senaryolar

| Senaryo | Ne yapar | Beklenen |
|---|---|---|
| happy path | Spec'ten üretilen geçerli verilerle istek atar | 2xx |
| zorunlu alan eksik (alan) | Geçerli body'den zorunlu bir alanı çıkarır | 400 / 422 |
| body eksik | Zorunlu olan body'yi hiç göndermez | 400 / 415 / 422 |
| zorunlu query eksik (parametre) | Zorunlu query parametresini göndermez | 400 / 422 |
| geçersiz karakter (parametre) | Sayısal veya uuid tipli id'ye `abc` gönderir | 400 / 404 (query için 400 / 422) |
| olmayan kaynak (parametre) | Var olmayan bir id gönderir | 404 / 400 |
| id gönderilmedi (parametre) | Path parametresini boş bırakır (`/orders/`) | 400 / 404 / 405 |

Path parametreleri için negatif senaryolar her parametre ayrı ayrı bozularak üretilir, diğer parametreler geçerli kalır.

## Rapor

Her koşumda `reports/` klasörüne şunlar yazılır:

- `report-<tarih>.html`: İnsan okuması için rapor
- `report-<tarih>.json`: Aynı verinin makine tarafından okunabilir hali
- `latest.html`: En son raporun kopyası

Raporda şunlar yer alır:

- Koşum zamanı, süre, Swagger URL'si ve base URL
- Toplam senaryo, PASS, FAIL sayıları ve başarı oranı
- Senaryo türüne göre dağılım tablosu
- Her senaryo için request (metod, URL, header'lar, body) ve response (durum kodu, süre, gövde)
- Başarısız senaryolar listede en üstte ve açık gelir, hata sebebiyle birlikte
