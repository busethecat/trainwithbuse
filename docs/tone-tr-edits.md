# Turkish tone edits — wellbeing (approved by Buse)

Apply to the TR strings only. EN/DE stay as they are, except rule 1 below.

## Global rules (TR)
1. **No em dashes (—) in TR user-facing text.** Use a full stop or a comma instead. (Also reduce them in EN/DE where a full stop works just as well.)
2. Natural spoken Turkish, "sen" form, warm but not pushy. No translated idioms.
3. The feature name "Örüntüler" becomes **"Kalıpların"** in all user-facing TR text (tab/card titles, "Örüntüler 14 check-in'den sonra açılır" → "Kalıpların 14 check-in'den sonra açılır", consent list "örüntülerini" → "kalıplarını", patFoot, cycPatK "Döngü kalıpların", cycPatWait, hormonalP). Keep the internal key names.

## 1. UI strings (TR)

| key | current | new |
|---|---|---|
| endWarm / ctxWarm | Bugün kendin için buradaydın — bu sayılır. | Bugün kendine zaman ayırdın. Bu az şey değil. |
| ctxLowEnergy | Enerjin mi düşük bugün? Bir Mobility ya da Pilates dersi de sayılır. Yaparsın! | Enerjin düşük mü? Mobility ya da Pilates dersi de sayılır. Hafif başla, yaparsın. |
| ctxStress | Bugün stresin yüksek. Önce birkaç sakin nefes almak ister misin? | Bugün stresin yüksek görünüyor. Önce birkaç sakin nefes alalım mı? |
| whyBack | Senin nedenin: “…” | Neden başladığını hatırla: “…” |
| rvWhy | Senin nedenin | Neden başladın |
| addNote (flow end) | Günlüğüne not ekle → | Günlüğüne bir not düş → |
| s3H | Yanına küçük alışkanlıklar? | Yanına küçük bir alışkanlık ekleyelim mi? |
| s3P | İsteğe bağlı, en fazla 2. Küçük ve düzenli kazanır. | İsteğe bağlı, en fazla 2. Az ama düzenli olan kazanır. |
| s4P | İsteğe bağlı. Tek satır, sadece senin için — zor günlerde sana hatırlatırım. | İsteğe bağlı. Tek satır, sadece senin için. Zor günlerde sana hatırlatırım. |
| hardH | Seni zorlayan ne? | Seni en çok ne zorluyor? |
| mail2P | Haftana kısa bir bakış — ayrıntılar panelinde seni bekliyor. | Haftana kısa bir bakış. Ayrıntılar panelinde seni bekliyor. |
| scale.energy | Bitkin, Düşük, İdare eder, İyi, Dolu | Bitkin, Düşük, İdare eder, İyi, Enerjik |
| scale.soreness | Yok, Hafif, Biraz, Belirgin, Çok | Yok, Hafif, Biraz, Epey, Çok |
| bTech.sigh name | Döngüsel iç çekiş | İç çekme nefesi |
| bTech.sigh desc | Burnundan iki kez nefes al, ağzından uzun bir nefes ver. | Burnundan art arda iki kez nefes al, ağzından yavaşça ver. |
| bTech.long name | Uzun nefes verme | Uzun veriş |
| bSrc | Döngüsel iç çekiş: Balban ve ark., … | İç çekme nefesi: Balban ve ark., Cell Reports Medicine (2023). |
| bDone | Harika. | Çok güzel. |
| ctxSteady | Bugün beş değerin de her zamankine yakın. | Bugün her şey her zamanki gibi. Güzel bir denge. |
| loggedDays | Son 14 günün {n} gününde kayıt var · {run} gün üst üste | Son 14 günde {n} gün kayıt · {run} gün üst üste |

## 2. Tone examples (TR "after" column)

| # | new TR |
|---|---|
| 1 | İlk rozetine bir ders kaldı. Seni derste görmek için sabırsızlanıyorum. |
| 2 | Henüz kaydettiğin bir ders yok. Sevdiğin dersin ♡ işaretine dokun, burada dursun. |
| 3 | Takvimde şimdilik ders yok. Yeni tarihler yakında. |
| 4 | Henüz bir Lab'in yok. Hazır olduğunda Lab seni adım adım bekliyor. |
| 5 | İlerlemen ilk seansından sonra burada görünecek. (unchanged) |
| 6 | Henüz Live Classes üyesi değilsin. Hazır olduğunda seninle çalışmayı çok isterim. |
| 7 | Günümü kaydet (unchanged) |
| 8 | Kaydedildi, teşekkürler! |
| 9 | Hedefine ulaştın! Şimdi dinlenmenin tadını çıkar. Toparlanmak da antrenmanın parçası. |
| 10 | Her seans sayılır, dinlenme günleri de. Yaparsın! (unchanged) |
| 11 | Yeni bir rozet kazandın, {name}! (unchanged) |
| 12 | On canlı ders! Gelmeye devam ediyorsun, bütün sır da bu. |
| 13 | İlk birebir seansın. Güzel bir şeyin başlangıcı. (unchanged) |
| 14 | Bir şeyler yüklenemedi. Sayfayı yenilemeyi dener misin? Verilerin güvende. |
| 15 | Her ders için teşekkür ederim, {name}. Kapım her zaman açık. |

## 3. Today's note fallback lines (TR, replace all 60 in order)

1. Bugün kendine zaman ayırdın. Bu az şey değil.
2. Az ama düzenli, çok ama ara sıradan iyidir.
3. Dinlenmek antrenmana ara vermek değil, antrenmanın kendisi.
4. Her antrenman "gidiyorum" demekle başlar. Sen onu zaten dedin.
5. Bazı günler ağır kaldırırsın, bazı günler sadece esnersin. İkisi de antrenman.
6. İlerleme, bırakmadığın haftalarda birikir.
7. Bugün bedenine iyi gelen neyse onu yap.
8. Vücudun bu hafta çok çalıştı. Bu gece ona iyi bir uykuyla teşekkür et.
9. Yavaş geçen günler de sayılır.
10. Hazır hissetmeyi bekleme. Başla, gerisi yolda gelir.
11. Güç, sıradan günlerde birikir.
12. Nefesini aldığından biraz daha uzun ver. Sonra başla.
13. Vücudunu dinle. O, her plandan iyi bilir.
14. On dakika da yeter. On dakika da kazançtır.
15. Sadece sonuçla değil, kurduğun alışkanlıkla da gurur duy.
16. Düzenli olmak, gelecekteki sana yaptığın bir iyilik.
17. Isınmaya ayırdığın zaman hiçbir zaman boşa gitmez.
18. Bir bardak su, biraz esneme, derin bir nefes. Küçük şeyler birikir.
19. Bugün yavaş gitsen de doğru yoldasın.
20. Bugün küçük kazançları kutla. Asıl fark onlarla oluşur.
21. İyi bir hafta, iyi bir günle başlar.
22. Kendi temponda git. Doğru tempo o.
23. Önce teknik, sonra ağırlık. Her zaman.
24. En iyi antrenman, gerçekten yaptığın antrenmandır.
25. Daha zorlarını atlattın. Bugün de atlatırsın.
26. Olduğun gibi gel, yeter.
27. Bugünkü mobilite çalışması, yarın daha rahat hareket etmek demek.
28. Gücün sessizce artıyor, henüz göremesen bile.
29. Bir günü mü kaçırdın? Kaldığın yerden devam et.
30. Emeğinin karşılığını dinlenirken alırsın.
31. Antrenmandan sonra nasıl hissetmek istiyorsun? Bugünü ona göre seç.
32. Biraz hareket, hiç hareketten her zaman iyidir.
33. Bu geceki iyi uyku, yarınki antrenmanın bir parçası.
34. Sürece güven, kendine de biraz sabır göster.
35. Vücudun bir proje değil. O senin yol arkadaşın.
36. Bugün antrenmanı bitirmeye değil, tadını çıkarmaya odaklan.
37. Kalıcı bir şey kuruyorsun.
38. Kendinle, en sevdiğin arkadaşınla konuşur gibi konuş.
39. En yoğun günlerde bile beş sakin nefese yer var.
40. Mesele mükemmel olmak değil, her seferinde geri dönmek.
41. Katıldığın her ders, olmak istediğin kişiye bir adım daha.
42. Biraz esne, biraz gülümse. Güzel bir başlangıç.
43. Yorgunluk bir mesaj, başarısızlık değil.
44. Yaparsın. Bugün olmazsa yarın.
45. Su iç, hareket et, dinlen, tekrarla.
46. Küçük adımlar da seni ileri taşır.
47. Kendi ilerlemene, bir arkadaşınınkine gösterdiğin kadar sabır göster.
48. Başlamanın yanlış yolu yok. Yeter ki başla.
49. Bir ay öncesine bak. Düşündüğünden çok yol aldın.
50. Bugün keyif için hareket et. Gerisi gelir.
51. Yavaş gitmek de sayılır, az yapmak da. Önemli olan devam etmek.
52. Bugünkü emeğin, yarınki sana bir hediye.
53. Sakin bir nefes, bütün antrenmanın havasını değiştirebilir.
54. İhtiyacın varsa dinlen. Akıllıca antrenman da budur.
55. Derste görüşürüz. Geri döndüğün için seninle gurur duyuyorum.
56. Yorgun gelip yavaş çalışmak da gelmek sayılır.
57. İşin zor kısmı alışkanlığı kurmak. Sen zaten kuruyorsun.
58. Omuzlar aşağı, derin bir nefes, hadi başlayalım.
59. Bugün kendine küçük de olsa bir alan aç.
60. Bugün kendine vakit ayırdığın için teşekkürler.

Note: lines 1 and 60 are close in meaning; the server rotates by day, so they never appear on consecutive days. Fine to keep both.
