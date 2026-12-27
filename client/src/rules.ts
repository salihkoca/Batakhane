// Sitede gösterilen oyun kuralları. Oyun motoru (src/engine.ts) bu kuralları uygular.

import type { Variant } from '../../src/engine';

export interface RuleSection {
  title: string;
  items: string[];
}

const ORTAK_OYUN = [
  'Yerdeki rengi takip etmek zorunludur. Elinde o renkten varsa onu atmalısın.',
  'Eli alabilecek daha büyük bir kartın varsa onu atmak zorundasın (büyükle geçme).',
  'Elinde yerdeki renk yoksa koz atmak zorundasın. Koz da yoksa istediğin kartı atabilirsin.',
  'Eli en büyük koz alır. Koz atılmamışsa, açılan rengin en büyük kartı alır. Eli alan bir sonraki eli açar.',
];

const SON = [
  'Oyun, odayı açanın seçtiği türe göre sürer: el sayılı oyunda (1, 3, 5, 7, 9 ya da 11 el) o kadar el oynanır; puanlı oyunda (75, 100 ya da 120 puan) bir el bitiminde biri (Eşli ya’da bir takım) hedef puana ulaşınca oyun biter. Her elde dağıtma sırası bir sonraki oyuncuya geçer.',
  'Oyun bitince en çok puanı toplayan "Kink", ikinci olan "Barnahçı", sonuncu olan "Gavaşlayan" lakabını alır.',
  'Valesiyle eli alan oyuncuya "Bacağa İş Yazdı ya" kartı verilir.',
  'Kızını atıp eli alamayan oyuncuya "Offf Gızını Siktirtti" kartı verilir. Elinde o renk olmadığı için atılan kız sayılmaz.',
];

export const RULES: Record<Variant, RuleSection[]> = {
  gommeli: [
    {
      title: 'Dağıtım',
      items: [
        'Oyun üç kişiyle ve 52 kartlık desteyle oynanır. Kartların büyüklük sırası: As, Papaz, Kız, Vale, 10, 9 ... 2.',
        'Her oyuncuya 16 kart dağıtılır. Kalan 4 kart kapalı olarak ortaya konur, buna gömü denir.',
      ],
    },
    {
      title: 'İhale',
      items: [
        'İhaleye dağıtanın sağındaki oyuncu başlar. Bu oyuncuya zoruncu denir.',
        'İhale 8 ile başlar. Sırası gelen oyuncu bir öncekinden yüksek bir sayı söyler ya da pas der. Pas diyen, o elin ihalesine bir daha katılamaz.',
        'Kimse 8 ya da daha yüksek bir sayı söylemezse ihale zoruncuya 7 ile kalır.',
        'İhaleyi alan, gömüye bakmadan önce kendi elinden istediği 4 kartı kapalı olarak yere gömer. Sonra yerdeki 4 gömü kartını eline alır ve kozu belirler. Gömülen kartlar kimsenin aldığı ele sayılmaz.',
      ],
    },
    {
      title: 'Oyun',
      items: [
        'İlk eli ihaleyi alan açar.',
        ...ORTAK_OYUN,
        'Koz, oyunda bir kez atılmadan (koz açılmadan) kozla el açılamaz. Elinde yalnızca koz kalan oyuncu için bu kural geçerli değildir.',
      ],
    },
    {
      title: 'Puanlama',
      items: [
        'İhaleyi alan, söylediği kadar ya da daha fazla el alırsa aldığı el sayısı kadar puan yazar.',
        'Söylediğinden az el alırsa batar ve ihale kadar eksi puan yazar. Fazla almak batırmaz.',
        'Diğer oyuncular aldıkları el sayısı kadar puan yazar. Hiç el alamayan oyuncu ihale kadar eksi yazar.',
      ],
    },
    { title: 'Oyun sonu ve özel kartlar', items: SON },
  ],
  kozmaca: [
    {
      title: 'Dağıtım',
      items: [
        'Oyun dört kişiyle ve 52 kartlık desteyle oynanır. Kartların büyüklük sırası: As, Papaz, Kız, Vale, 10, 9 ... 2.',
        'Her oyuncuya 13 kart dağıtılır. Koz her zaman maçadır, ihale yapılmaz.',
      ],
    },
    {
      title: 'Söz',
      items: [
        'Kartlara baktıktan sonra her oyuncu sırayla kaç el alacağını söyler.',
        'Söze dağıtanın sağındaki oyuncu, yani zoruncu başlar. Zoruncu en az 4 demek zorundadır.',
        'Diğer oyuncular 0 ile 13 arasında istedikleri sayıyı söyleyebilir.',
      ],
    },
    {
      title: 'Oyun',
      items: [
        'İlk eli zoruncu açar.',
        ...ORTAK_OYUN,
        'Maça, oyunda bir kez atılmadan maçayla el açılamaz. Elinde yalnızca maça kalan oyuncu için bu kural geçerli değildir.',
      ],
    },
    {
      title: 'Puanlama',
      items: [
        'Söylediği kadar el alan oyuncu, sözünün 10 katı puan yazar. Örneğin 4 deyip 4 el alan 40 yazar.',
        'Söylediğinden bir el bile fazla ya da eksik alan batar ve sözünün 10 katı kadar eksi yazar. Örneğin 4 deyip 5 ya da 3 el alan eksi 40 yazar.',
      ],
    },
    { title: 'Oyun sonu ve özel kartlar', items: SON },
  ],
  esli: [
    {
      title: 'Dağıtım',
      items: [
        'Oyun dört kişiyle, iki takım halinde oynanır. Karşılıklı oturan oyuncular eştir.',
        'Her oyuncuya 13 kart dağıtılır. Kartların büyüklük sırası: As, Papaz, Kız, Vale, 10, 9 ... 2.',
      ],
    },
    {
      title: 'İhale',
      items: [
        'İhaleye dağıtanın sağındaki oyuncu, yani zoruncu başlar.',
        'İhale 8 ile başlar. Sırası gelen oyuncu bir öncekinden yüksek bir sayı söyler ya da pas der. Pas diyen, o elin ihalesine bir daha katılamaz.',
        'Kimse 8 ya da daha yüksek bir sayı söylemezse ihale zoruncuya 7 ile kalır.',
        'İhaleyi alan kozu belirler. Takımdaki iki oyuncunun aldığı eller birlikte sayılır.',
      ],
    },
    {
      title: 'Oyun',
      items: [
        'İlk eli ihaleyi alan açar.',
        ...ORTAK_OYUN,
        'Diğer oyunlardan farklı olarak eşlide koz açılmadan da kozla el açılabilir.',
      ],
    },
    {
      title: 'Puanlama',
      items: [
        'İhaleyi alan takım, söylediği kadar ya da daha fazla el alırsa aldığı el sayısı kadar puan yazar.',
        'Söylediğinden az el alırsa batar ve ihale kadar eksi puan yazar. Fazla almak batırmaz.',
        'Karşı takım aldığı el sayısı kadar puan yazar.',
      ],
    },
    {
      title: 'Oyun sonu ve özel kartlar',
      items: [
        ...SON.slice(0, 1),
        'Oyun bitince kazanan takımın iki oyuncusu da "Kink", kaybeden takımın iki oyuncusu da "Gavaşlayan" lakabını alır.',
        ...SON.slice(2),
      ],
    },
  ],
};
