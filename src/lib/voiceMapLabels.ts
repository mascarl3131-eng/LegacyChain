import type { LangCode } from './i18n';

type MapLabels = [title: string, explanation: string, empty: string, list: string, unmapped: string, variants: string];
const labels: Record<LangCode, MapLabels> = {
  en: ['Public voices map', 'Only published, unsealed voices. Markers represent countries, not individual locations.', 'No public voices to show.', 'Browse countries', 'Not on this map', 'Choose a recorded country label'],
  fr: ['Carte des voix publiques', 'Uniquement les voix publiées et ouvertes. Les repères désignent des pays, pas des lieux individuels.', 'Aucune voix publique à afficher.', 'Parcourir les pays', 'Non représenté sur la carte', 'Choisir un libellé de pays enregistré'],
  es: ['Mapa de voces públicas', 'Solo voces publicadas y abiertas. Los marcadores representan países, no ubicaciones individuales.', 'No hay voces públicas que mostrar.', 'Explorar países', 'No figura en el mapa', 'Elegir el nombre registrado del país'],
  pt: ['Mapa de vozes públicas', 'Apenas vozes publicadas e abertas. Os marcadores representam países, não localizações individuais.', 'Não há vozes públicas para mostrar.', 'Explorar países', 'Fora deste mapa', 'Escolher o nome registado do país'],
  de: ['Karte öffentlicher Stimmen', 'Nur veröffentlichte, geöffnete Stimmen. Markierungen stehen für Länder, nicht einzelne Standorte.', 'Keine öffentlichen Stimmen vorhanden.', 'Länder durchsuchen', 'Nicht auf dieser Karte', 'Gespeicherte Länderbezeichnung wählen'],
  it: ['Mappa delle voci pubbliche', 'Solo voci pubblicate e aperte. I marcatori rappresentano paesi, non luoghi individuali.', 'Nessuna voce pubblica da mostrare.', 'Esplora i paesi', 'Non presente sulla mappa', 'Scegli il nome registrato del paese'],
  ar: ['خريطة الأصوات العامة', 'الأصوات المنشورة والمفتوحة فقط. تمثل العلامات البلدان لا المواقع الفردية.', 'لا توجد أصوات عامة للعرض.', 'تصفح البلدان', 'غير ممثل على الخريطة', 'اختر اسم البلد المسجل'],
  zh: ['公开留言地图', '仅显示已发布且已解封的留言。标记代表国家，而非个人位置。', '暂无公开留言。', '浏览国家', '地图未显示', '选择已记录的国家名称'],
  ja: ['公開された声の地図', '公開済みで開封された声のみ。マーカーは国を示し、個人の所在地ではありません。', '表示できる公開の声はありません。', '国を探す', '地図表示なし', '登録された国名を選択'],
  ko: ['공개 목소리 지도', '공개되고 개봉된 목소리만 표시합니다. 표시는 개인 위치가 아닌 국가를 나타냅니다.', '표시할 공개 목소리가 없습니다.', '국가 탐색', '지도에 표시되지 않음', '기록된 국가 이름 선택'],
  ru: ['Карта публичных голосов', 'Только опубликованные и открытые голоса. Метки обозначают страны, а не места отдельных людей.', 'Нет публичных голосов.', 'Обзор стран', 'Нет на карте', 'Выберите записанное название страны'],
  hi: ['सार्वजनिक आवाज़ों का मानचित्र', 'केवल प्रकाशित और खोली गई आवाज़ें। चिह्न देशों को दर्शाते हैं, व्यक्तियों के स्थानों को नहीं।', 'दिखाने के लिए कोई सार्वजनिक आवाज़ नहीं है।', 'देश देखें', 'मानचित्र पर नहीं', 'दर्ज देश का नाम चुनें'],
  sw: ['Ramani ya sauti za umma', 'Sauti zilizochapishwa na kufunguliwa pekee. Alama zinaonyesha nchi, si maeneo ya watu binafsi.', 'Hakuna sauti za umma za kuonyesha.', 'Vinjari nchi', 'Haipo kwenye ramani', 'Chagua jina la nchi lililorekodiwa'],
  nl: ['Kaart van openbare stemmen', 'Alleen gepubliceerde, geopende stemmen. Markeringen tonen landen, geen individuele locaties.', 'Geen openbare stemmen om te tonen.', 'Landen bekijken', 'Niet op deze kaart', 'Kies de opgeslagen landnaam'],
};
export const voiceMapLabels = (lang: LangCode) => labels[lang] ?? labels.en;