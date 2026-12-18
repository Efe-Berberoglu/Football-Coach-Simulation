/**
 * Procedural fictional name pools and generators for persons, towns, clubs,
 * 3-letter club abbreviations, and original badge symbols.
 */

import type { Rng } from '../core/rng';
import { MORE_NAME_POOLS, MORE_NAME_STYLES, MORE_TOWN_FALLBACKS, type MoreNameStyle } from './namesMore';

type BaseNameStyle = 'turkish' | 'english' | 'spanish' | 'portuguese' | 'german' | 'french';

/** Supported cultural naming styles for generated world entities. */
export type NameStyle = BaseNameStyle | MoreNameStyle;

/** All supported naming styles in canonical order. */
export const NAME_STYLES: readonly NameStyle[] = [
  'turkish',
  'english',
  'spanish',
  'portuguese',
  'german',
  'french',
  ...MORE_NAME_STYLES,
];

/** Word lists and club naming patterns for a single naming style. */
export interface NamePool {
  first: readonly string[];
  last: readonly string[];
  towns: readonly string[];
  clubPatterns: readonly string[];
}

function words(raw: string): readonly string[] {
  return raw.trim().split(/\s+/);
}

/** Original generic badge symbol identifiers for procedural club crests. */
export const BADGE_SYMBOLS: readonly string[] = words(`
  anchor anvil bell bolt bridge castle chevron compass crescent crown
  falcon feather flame gate griffin key laurel lighthouse mountain oak
  phoenix pine shield-crest ship stag star sun sword tower wave
  wheat wheel
`);

const BASE_NAME_POOLS: Record<BaseNameStyle, NamePool> = {
  turkish: {
    first: words(`
      Adem Adnan Ahmet Akif Akın Alper Altan Anıl Aras Arda
      Arif Ata Atakan Aydın Ayhan Aykut Aziz Bahadır Barış Batuhan
      Bayram Bekir Berat Berk Berkan Berkay Berke Bilal Bora Buğra
      Burak Burhan Bülent Can Caner Celal Cem Cemal Cengiz Cenk
      Cihan Coşkun Çağatay Çağlar Çağrı Çetin Çınar Davut Demir Deniz
      Doğan Doğukan Doruk Efe Egemen Ekrem Emin Emir Emirhan Emrah
      Emre Enes Engin Eray Ercan Erdal Erdem Eren Ergün Erhan
      Erkan Erol Ersin Ertan Evren Eymen Eyüp Fatih Ferdi Ferhat
      Ferit Fırat Fikret Fuat Furkan Gökay Gökhan Görkem Güven Hakan
      Halil Halit Haluk Hamza Harun Hasan Hüseyin İbrahim İdris İhsan
      İlhan İlker İlyas İrfan İsmail Kaan Kadir Kamil Kazım Kemal
      Kenan Kerem Kerim Kıvanç Koray Kubilay Kürşat Levent Mahir Mahmut
      Mehmet Melih Mert Mesut Mete Metin Murat Musa Mustafa Nadir
      Necati Nedim Nihat Nuri Oğuz Oğuzhan Okan Oktay Onur Orçun
      Orhan Orkun Osman Ozan Ömer Önder Özgür Poyraz Ramazan Recep
      Rıdvan Salih Samet Sarp Seçkin Sedat Selçuk Selim Semih Sercan
      Serdar Serhat Serkan Sinan Soner Süleyman Şafak Şahin Taha Tahir
      Talha Tamer Taner Tarık Tayfun Taylan Tekin Timur Tolga Tufan
      Tugay Tuna Tuncay Tunç Turgay Turgut Ufuk Uğur Ulaş Umut
      Utku Ümit Ünal Vedat Volkan Yağız Yahya Yakup Yaman Yasin
      Yaşar Yavuz Yiğit Yunus Yusuf Yücel Yüksel Zafer Zeki Ziya
    `),
    last: words(`
      Acar Akbaş Akbulut Akça Akçay Akdağ Akgül Akgün Akın Akman
      Akpınar Aksoy Aksu Aktaş Akyol Akyüz Albayrak Alkan Alpay Altan
      Altay Altınok Arıkan Arpacı Arslan Aslan Atalay Ataman Ateş Avcı
      Ayaz Aydın Aydoğan Aydoğdu Aygün Bağcı Bahar Bakır Balaban Balcı
      Balkan Barut Başak Başar Başaran Bayar Baykal Bayrak Bayraktar Bayram
      Baysal Bektaş Bilge Bilgin Bolat Bozkurt Budak Bulut Bülbül Candan
      Ceyhan Ceylan Coşkun Çağlar Çakmak Çalışkan Çamlı Çavdar Çelebi Çetin
      Çetinkaya Çevik Çiçek Çiftçi Çınar Çoban Çolak Dağlı Değer Demir
      Demirbaş Demirci Demirhan Demirtaş Deniz Dikmen Dilber Dinç Dinçer Doğan
      Doğru Dönmez Duman Durak Duran Durgun Durmaz Durmuş Dursun Dündar
      Ekinci Elmas Engin Erbaş Ercan Erdal Erdem Erdemir Erdoğdu Eren
      Ergin Ergün Erhan Erkal Erkan Eroğlu Ersoy Ertaş Ertürk Esen
      Fidan Fırat Genç Gezer Girgin Gökçe Gökdemir Gökmen Göksel Göksu
      Göktaş Gündüz Güner Güney Güngör Gürbüz Gürcan Gürkan Gürsoy Güven
      Güzel Harmancı Hazar Ilgaz Işık İlhan İnan İnce İpek Kahraman
      Kalaycı Kalkan Kandemir Kaplan Karaaslan Karabulut Karaca Karadağ Karagöz Karahan
      Karakaş Karakaya Karakoç Karakuş Karaman Karataş Kartal Kavak Kayalı Kaynak
      Kazancı Keleş Keser Keskin Kılıç Kılınç Kıvanç Kızılkaya Kocaman Koç
      Koçak Konak Korkut Koru Koyuncu Köksal Köse Kurt Kurtuluş Kutlu
      Küçük Mercan Mutlu Nalbant Narin Ocak Oğuz Okay Okur Oral
      Orhan Orman Ortaç Oruç Öcal Öktem Ölmez Önal Öncü Önder
      Öner Özbek Özdemir Özden Özer Özgür Özkan Özkaya Özmen Öztürk
      Pala Pamuk Parlak Peker Pınar Polat Poyraz Sağlam Salman Sancak
      Sarıca Sarıkaya Sarıtaş Savaş Sayar Saygın Seçkin Selçuk Selvi Semerci
      Serbest Sert Sevim Sevinç Seyhan Sezer Sezgin Solak Solmaz Sönmez
      Soydan Soylu Sözer Subaşı Sungur Sümer Şeker Şen Şener Şengül
      Şentürk Şimşek Şirin Taner Tarhan Taşçı Taşdemir Taşkın Tatar Tatlı
      Tekin Temel Temiz Terzi Tezcan Timur Tiryaki Toker Tokgöz Toksöz
      Topçu Toprak Topuz Toraman Torun Tuğcu Tuncer Tunç Turgut Turhan
      Türkmen Türkoğlu Uçar Uğurlu Uludağ Ulusoy Ulutaş Ural Uslu Usta
      Uyar Uygun Uysal Uzun Ünal Ünlü Ünsal Üstün Vardar Varol
      Vural Yağcı Yağmur Yakut Yalman Yaman Yapıcı Yardımcı Yavaş Yavuz
      Yayla Yener Yetkin Yiğit Yoldaş Yörük Yüce Yücel Yüksel Zeybek
    `),
    towns: words(`
      Akçakonak Altınboğaz Ardıçhisar Bakırliman Batıkonak Bozliman Buzulvadi Çakılkıyı Çınarboğaz Dalgahisar
      Defnevadi Demirboğaz Doğuvadi Dorukvadi Fıstıkvadi Gökliman Gölkonak Gümüşboğaz Güneyyaka Harnupkıyı
      İmbatliman Kartalyaka Kavakvadi Kayaçayır Kehribarova Kekikhisar Kıraçvadi Kızılboğaz Korhisar Körfezyaka
      Kumkonak Kuzeyliman Lodoskıyı Martıliman Meltemyaka Mercanliman Meşekonak Nergiskıyı Poyrazhisar Rüzgarhisar
      Sarpburun Sarpkonak Sazboğaz Sedirliman Sıravadi Sislivadi Söğütliman Sümbülvadi Şafakyaka Şahinboğaz
    `),
    clubPatterns: [
      '{town} SK',
      '{town} FK',
      '{town}spor',
      '{town} İdman Yurdu',
      '{town} Gücü',
      '{town} Birlik',
      '{town} Gençlik',
      '{town} Demirspor',
      '{town} Yıldızı',
      '{town} Atletik',
    ],
  },

  english: {
    first: words(`
      Aaron Adam Adrian Aidan Alan Albert Alec Alex Alfie Alistair
      Andrew Angus Anthony Archie Arthur Ashley Austin Barnaby Barry Ben
      Benjamin Bernard Billy Blake Bradley Brandon Brett Brian Bruce Callum
      Calvin Cameron Carl Charles Charlie Chris Christian Ciaran Colin Connor
      Craig Curtis Dale Damian Dan Daniel Danny Darren Daryl David
      Dean Declan Dennis Derek Dominic Donald Douglas Duncan Dylan Eddie
      Edward Elliott Ellis Eric Ethan Euan Evan Ewan Finlay Finn
      Francis Frank Fraser Freddie Gareth Gary Gavin Geoffrey George Glen
      Gordon Graham Grant Greg Gregory Guy Hamish Harley Harold Harrison
      Harry Harvey Hayden Henry Howard Hugh Iain Ian Isaac Jack
      Jacob Jake James Jamie Jason Jasper Jay Jeffrey Jeremy Jesse
      Joe Joel John Jonathan Jordan Joseph Josh Joshua Jude Julian
      Justin Karl Keith Kenneth Kevin Kieran Kyle Lance Laurence Lee
      Leo Leon Leonard Lewis Liam Lloyd Logan Louis Lucas Luke
      Malcolm Marcus Mark Martin Mason Matthew Max Michael Miles Mitchell
      Morgan Nathan Neil Nicholas Nick Nigel Noah Nolan Norman Oliver
      Ollie Oscar Owen Patrick Paul Peter Philip Ralph Raymond Reece
      Richard Ricky Rob Robert Robin Rory Ross Rowan Roy Russell
      Ryan Sam Samuel Scott Sean Sebastian Seth Shane Shaun Simon
      Spencer Stanley Stephen Steven Stewart Stuart Theo Thomas Timothy Toby
      Tom Tommy Tony Trevor Tristan Tyler Victor Vincent Warren Wayne
    `),
    last: words(`
      Abbott Aldridge Allen Andrews Archer Armstrong Ashby Ashton Atkinson Bailey
      Bennett Benson Bentley Bingham Birch Bishop Blackburn Bolton Booth Bradley
      Cameron Campbell Carey Carpenter Carter Cartwright Chadwick Chambers Chandler Chapman
      Cooper Copeland Corbett Crawford Crossley Crowther Cullen Cunningham Curtis Dalton
      Douglas Doyle Drake Dudley Duffy Duncan Durham Eastwood Eaton Eccles
      Fielding Finch Findlay Firth Fisher Fitzgerald Flanagan Fleming Flint Flynn
      Garland Garrett Gibson Gilbert Gillespie Glover Goddard Goodwin Gould Granger
      Hanson Harding Hargreaves Harper Hartley Harvey Hastings Hatton Hawkins Hayden
      Hollis Hopkins Horne Horton Howarth Howell Hubbard Hudson Humphreys Hutchinson
      Keenan Kemp Kendall Kennedy Kershaw Kirby Knowles Laidlaw Lambert Lancaster
      Lovell MacGregor MacLeod Maddox Mahoney Malone Manning Mansfield Markham Marlow
      McFarlane McGowan McIntyre McKenna McKenzie McLean Meadows Mercer Meredith Metcalfe
      Morrison Morrow Mortimer Morton Muir Mulholland Mullen Munro Murdoch Murray
      Nolan Norman Norris Norton Nugent Nuttall Oakes Oakley Ogden Oldfield
      Paterson Patterson Paxton Peacock Pearce Pearson Pemberton Penrose Percival Perkins
      Radcliffe Radford Rafferty Ramsay Randall Rankin Ratcliffe Rawlins Rawson Redfern
      Ridley Rigby Riley Ritchie Roach Robinson Roderick Rogan Roper Rossiter
      Saunders Savage Sawyer Schofield Scully Seaton Seddon Selby Senior Sexton
      Sherwood Shields Simmonds Simpson Sinclair Singleton Skinner Slater Smart Smedley
      Stevens Stevenson Stewart Stirling Stockdale Stockton Stoddard Stokes Storey Stott
      Telford Tempest Temple Tennant Thatcher Thomas Thompson Thomson Thorne Thornhill
      Tunstall Turnbull Turner Turpin Turton Tweedie Tyndall Tyrer Tyrrell Tyson
      Waite Wakefield Walden Waldron Wallace Waller Wallis Walsh Walters Walton
      Whiting Whittaker Whittle Whitworth Wickham Wiggins Wilcox Wilding Wilkins Wilkinson
      Worthington Wray Wren Wrigley Wyatt Wylie Wynn Yardley Yarrow Yates
    `),
    towns: words(`
      Alderhirst Bramblewich Briarcrag Chalkhirst Cinderhirst Cloverwich Copperwich Cragmere Driftmere Duskwater
      Emberford Fallowstead Fenwold Fernwich Flintmere Galewich Gorsehaven Graywold Harrowhirst Hazelcombe
      Heathcrag Ironwich Kestrelford Larkstead Lindenhirst Marrowmere Mistcombe Moorcrag Nettlewick Oakhirst
      Ospreymere Pebbleford Quarrywich Ravenwold Reedhirst Rowanmere Ryewold Sablewich Saltcrag Shalehaven
      Spiremere Stagwich Stormhirst Thistleford Thornwold Tidemere Vesperwich Wrenhirst Yarrowford Yewmere
    `),
    clubPatterns: [
      '{town} FC',
      '{town} United',
      '{town} City',
      '{town} Town',
      '{town} Athletic',
      '{town} Rovers',
      '{town} Wanderers',
      '{town} Albion',
      'AFC {town}',
      '{town} County',
    ],
  },

  spanish: {
    first: words(`
      Aarón Abel Adrián Agustín Aitor Alan Alberto Alejandro Alex Alfonso
      Alfredo Alonso Álvaro Amadeo Amador Andrés Ángel Aníbal Antonio Ariel
      Armando Arnau Arturo Augusto Aurelio Baltasar Bartolomé Bastián Beltrán Benjamín
      Bernardo Blas Borja Brais Bruno Camilo Carlos Carmelo Cayetano César
      Christian Claudio Clemente Cristóbal Damián Daniel Darío David Diego Domingo
      Edgar Eduardo Efraín Elías Eloy Emilio Enrique Enzo Erick Ernesto
      Esteban Eugenio Eusebio Ezequiel Fabián Facundo Federico Felipe Félix Fermín
      Fernando Fidel Flavio Francisco Franco Gabriel Gael Gaspar Genaro Gerardo
      Germán Gilberto Gonzalo Gregorio Guillermo Gustavo Héctor Hernán Hilario Horacio
      Hugo Humberto Iago Ian Ibai Ignacio Iker Imanol Iñaki Iñigo
      Isaac Isidoro Ismael Israel Iván Jacinto Jaime Jairo Javier Jerónimo
      Jesús Joan Joaquín Joel Jon Jonás Jonathan Jordi Jorge José
      Josué Juan Julián Julio Justo Kevin Lautaro Leandro Leo León
      Leonardo Leopoldo Lisandro Lorenzo Lucas Luciano Lucio Luis Manuel Marc
      Marcelo Marco Marcos Mariano Mario Martín Mateo Matías Mauricio Mauro
      Maximiliano Máximo Miguel Mikel Moisés Nahuel Néstor Nicolás Noé Octavio
      Omar Oriol Orlando Óscar Osvaldo Pablo Pascual Patricio Pau Pedro
      Pelayo Pol Rafael Ramiro Ramón Raúl Renzo Ricardo Roberto Rodolfo
      Rodrigo Rogelio Román Rubén Salvador Samuel Sancho Santiago Saúl Sebastián
      Sergio Simón Tadeo Teodoro Tomás Ulises Unai Valentín Vicente Víctor
    `),
    last: words(`
      Abad Acosta Aguado Aguilar Aguirre Alarcón Alcaraz Alegre Alfaro Alvarado
      Amador Amaya Andreu Angulo Aparicio Aragón Aranda Arellano Arenas Arias
      Barrera Barrientos Barrios Barroso Bastida Bautista Becerra Bellido Belmonte Beltrán
      Bolaños Bonilla Borrego Briones Bueno Buitrago Burgos Bustamante Caballero Cabezas
      Cantero Cantón Cañada Cañas Carballo Carbonell Cardona Carmona Carpio Carrasco
      Castillo Castro Catalán Cebrián Centeno Cepeda Cerezo Cervera Céspedes Chacón
      Córdoba Cornejo Coronado Corral Cortés Criado Cruz Cuadrado Cuéllar Cuenca
      Encinas Enríquez Escalante Escobar Escudero Espejo Espinosa Esteban Esteve Estrada
      Fuentes Galán Galindo Gallardo Gallego Gálvez Gámez Garay García Garrido
      Gordillo Gracia Granados Guerra Guerrero Guevara Guillén Gutiérrez Guzmán Heras
      Ibáñez Ibarra Iglesias Infante Iriarte Izquierdo Jaén Jara Jiménez Jordán
      Leiva León Llamas Llanos Llorens López Lorente Lorenzo Losada Lozano
      Marcos Marín Mariscal Maroto Martí Martín Martínez Mateo Mateos Medina
      Molinero Monge Monroy Montalvo Montero Montes Montoro Montoya Mora Morales
      Navarro Nieto Noguera Noriega Novoa Ocaña Olivares Olmedo Ordóñez Orellana
      Palomino Pardo Paredes Pareja Parra Pascual Pastor Patiño Pedraza Peláez
      Porras Portillo Pozo Prado Prieto Puerta Puig Pujol Quesada Quevedo
      Requena Revilla Rey Reyes Rincón Ríos Rivas Rivera Rivero Robledo
      Salamanca Salazar Salcedo Salinas Sanabria Sandoval Santana Santiago Santos Sanz
      Soriano Sosa Sotelo Soto Taboada Tamayo Tapia Tejada Tejedor Tejero
      Trujillo Ugarte Ulloa Urbano Ureña Uriarte Uribe Urrutia Valcárcel Valdivieso
      Vega Velarde Velasco Velázquez Vélez Vera Verdugo Vergara Vicente Vico
      Vizcaíno Yáñez Yuste Zabala Zabalza Zafra Zambrano Zapata Zaragoza Zarza
    `),
    towns: words(`
      Albacor Albamir Albazares Aldeabrava Altomir Arenamir Belverda Brisavalle Campoluz Campoverda
      Castelbrava Castelmir Castronava Cendralba Cerromir Clarovalle Cobremar Costamira Encinamira Fuentebrisa
      Fuentenava Lomabrava Lumabrera Marzara Miraviento Montebrava Monteclar Montezarza Navalclar Navalverda
      Olivamir Orovalles Peñabrisa Peñalumbra Piedraluz Pinaralba Pradomir Puertoluz Ríoalba Ríocobre
      Rocabrisa Rocalba Serramir Solbrava Solvalles Torrebrisa Torreclar Valcendra Valdauro Villalcor
    `),
    clubPatterns: [
      'CF {town}',
      'CD {town}',
      'UD {town}',
      'SD {town}',
      'Atlético {town}',
      'Deportivo {town}',
      'Real {town}',
      'Racing {town}',
      'Unión {town}',
      '{town} Balompié',
    ],
  },

  portuguese: {
    first: words(`
      Abel Adão Adelino Adolfo Adriano Afonso Agostinho Aires Alberto Alexandre
      Alfredo Álvaro Amadeu Américo Amílcar André Ângelo Aníbal Anselmo António
      Arlindo Armando Arnaldo Artur Augusto Baltazar Benedito Benjamim Bento Bernardo
      Breno Bruno Caetano Caio Camilo Carlos Casimiro Cauã Celso César
      Cláudio Clemente Constantino Cristiano Cristóvão Custódio Damião Daniel Danilo Dario
      Davi David Décio Delfim Dénis Dinis Diogo Domingos Duarte Eduardo
      Egas Elias Elísio Emanuel Emílio Enzo Érico Ernâni Ernesto Estêvão
      Eugénio Eurico Evaristo Ezequiel Fabiano Fábio Fabrício Fausto Feliciano Felipe
      Félix Fernando Filipe Flávio Francisco Frederico Gabriel Gaspar Geraldo Germano
      Gil Gilberto Gonçalo Gregório Guilherme Gustavo Heitor Hélder Henrique Hermano
      Hermínio Homero Honório Horácio Hugo Humberto Iago Ícaro Inácio Isaías
      Isidoro Ismael Israel Ivan Ivo Jacinto Jaime Jairo Jerónimo João
      Joaquim Joel Jonas Jorge José Josué Júlio Juvenal Laércio Leandro
      Leonardo Lino Lourenço Luan Lucas Luciano Lúcio Luís Manuel Marcelo
      Márcio Marco Marcos Mariano Mário Martim Mateus Matias Maurício Mauro
      Micael Miguel Moacir Moisés Murilo Nataniel Nelson Nestor Nicolau Nilton
      Norberto Nuno Octávio Olavo Omar Orlando Óscar Osvaldo Otávio Patrício
      Paulo Pedro Quirino Rafael Raimundo Ramiro Raul Reginaldo Reinaldo Renato
      Ricardo Roberto Rodolfo Rodrigo Rogério Romeu Roque Rubens Rui Salvador
      Samuel Sandro Santiago Saulo Sebastião Sérgio Sílvio Simão Tadeu Teodoro
      Tiago Tomás Túlio Ulisses Valdemar Valentim Valter Vasco Vicente Vítor
    `),
    last: words(`
      Abranches Abreu Aguiar Aires Albergaria Albuquerque Alcântara Alencar Alípio Almeida
      Anjos Antunes Aragão Aranha Araújo Aredes Areias Areosa Arrais Arruda
      Barbosa Barcelos Barreira Barreiros Barreto Barros Bastos Batista Beirão Belo
      Borba Borges Botelho Braga Bragança Branco Brandão Brasil Braz Brito
      Campos Canavarro Cândido Canedo Canto Capela Cardoso Carneiro Carreira Carrilho
      Chaves Cintra Cirilo Clemente Coelho Coimbra Colaço Conde Cordeiro Correia
      Damasceno Damásio Dantas Delgadinho Delgado Diogo Dionísio Domingues Donato Dourado
      Feijó Feitosa Felgueiras Feliciano Ferrão Ferraz Ferreira Fialho Fidalgo Figueira
      Franco Freire Freitas Fróis Frota Furtado Galhardo Galvão Gama Garcia
      Goulart Gouveia Graça Granja Grilo Gueiros Guerra Gusmão Henriques Herculano
      Lacerda Ladeira Lage Lago Lages Lamego Lameira Landim Laranjeira Leal
      Lobo Lomba Lopes Loureiro Lourenço Lucena Macedo Machado Macieira Maciel
      Mariano Marinho Marins Marques Marreiros Martins Mascarenhas Mata Mateus Matias
      Moita Moniz Montalvo Monteiro Montenegro Montes Morais Moreira Morgado Mortágua
      Nóbrega Nogueira Noronha Novais Novo Oliveira Ornelas Osório Pacheco Padilha
      Parreira Passos Patrão Pavão Peçanha Pedreira Pedroso Peixoto Penha Penteado
      Pinho Pinto Pires Pitta Poças Pombo Pontes Portela Portilho Porto
      Rabelo Ramalho Ramires Rangel Raposo Rebelo Rego Reis Resende Ribeiro
      Sá Sabino Sacramento Saldanha Sales Salgado Salgueiro Salomão Salvador Sampaio
      Serafim Serpa Serra Serrano Severino Severo Silveira Silvério Simões Siqueira
      Teixeira Teles Tenório Terra Tinoco Toledo Tomaz Tomé Torquato Torres
      Valverde Varela Vargas Vasconcelos Vasques Vaz Veiga Ventura Viana Vicente
      Videira Vidigal Vieira Vilaça Vilela Vilhena Xavier Ximenes Zacarias Zambujal
    `),
    towns: words(`
      Alvacosta Alvario Alvavale Arealva Azinhavel Belcais Belmaré Belserra Brisavel Caisbravo
      Caislargo Campolago Canavale Castelbravo Castelmaré Cendrão Cerrolago Claracais Claravale Costalago
      Costalva Douravale Encostal Fozclara Fozdourada Fozverde Lagoabrava Lagoaclara Lameiralva Linhavale
      Maréclara Marénova Miracais Miravela Montebravo Monteclaro Montelago Navalva Olivacais Ourocais
      Pedraclara Pedralago Pinhalvo Pontebrava Ponteclara Portobravo Portolago Ribeiralva Serraclara Valemaré
    `),
    clubPatterns: [
      'FC {town}',
      'SC {town}',
      'CD {town}',
      'GD {town}',
      'AD {town}',
      'Sporting {town}',
      'Atlético {town}',
      'União {town}',
      'Estrela {town}',
      'Vitória {town}',
    ],
  },

  german: {
    first: words(`
      Achim Adrian Albert Albrecht Alexander Alfred André Andreas Anton Armin
      Arne Arnold Arthur August Axel Bastian Ben Benedikt Benjamin Bernd
      Bernhard Björn Boris Bruno Carsten Christian Christoph Clemens Colin Constantin
      Daniel David Dennis Dieter Dietmar Dirk Dominik Eberhard Edgar Edmund
      Eduard Egon Elias Emil Enrico Erik Ernst Erwin Eugen Fabian
      Falk Felix Ferdinand Finn Florian Frank Franz Frederik Friedrich Fritz
      Georg Gerald Gerd Gerhard Gero Gregor Guido Gunnar Günter Gustav
      Hagen Hannes Hans Harald Hartmut Hauke Heiko Heinrich Heinz Helmut
      Hendrik Henning Henry Herbert Hermann Holger Horst Hubert Hugo Ingo
      Jakob Jan Janek Jannik Jannis Jasper Jens Joachim Jochen Johann
      Johannes Jonas Jonathan Jörg Jörn Josef Julian Julius Jürgen Justus
      Kai Karl Karsten Kaspar Kevin Kilian Klaus Knut Konrad Konstantin
      Kurt Lars Lasse Leander Lennard Lennart Leo Leon Leonard Leopold
      Linus Lorenz Lothar Louis Luca Lucas Ludwig Lukas Lutz Maik
      Malte Manfred Manuel Marc Marcel Marco Marcus Marek Marian Mario
      Marius Markus Martin Marvin Matteo Matthias Maurice Max Maximilian Michael
      Michel Milan Mirko Moritz Nico Niklas Niko Nikolaus Nils Noah
      Norbert Olaf Ole Oliver Oskar Otto Pascal Patrick Paul Peer
      Peter Philip Philipp Rafael Rainer Ralf Reiner Reinhard Reinhold René
      Richard Robert Robin Roland Rolf Roman Ruben Rüdiger Rudolf Sascha
      Sebastian Severin Siegfried Simon Sören Stefan Steffen Stephan Sven Theo
      Theodor Thilo Thomas Thorben Thorsten Till Tim Timo Tobias Tom
      Torben Torsten Tristan Udo Ulf Ulrich Uwe Valentin Viktor Volker
      Walter Werner Wilhelm Willi Winfried Wolf Wolfgang Wolfram Yannick Yannik
    `),
    last: words(`
      Abel Ackermann Adam Adler Ahrens Albers Albert Albrecht Althaus Altmann
      Bartels Barth Bauer Baum Baumgartner Bayer Beck Becker Beckmann Behrendt
      Bittner Blank Blum Bock Bode Böhm Böttcher Braun Breuer Brinkmann
      Dehner Demuth Dettmer Diehl Dietrich Dietz Dittrich Doll Dorn Döring
      Emmerich Enders Engel Engelhardt Engelmann Erb Erhard Ernst Esser Faber
      Frick Fricke Friedmann Fries Frisch Fritsche Fritz Fröhlich Fuchs Fuhrmann
      Gräfe Greiner Grimm Grohmann Grote Groth Gruber Grüner Günther Haag
      Heck Hecker Heide Heider Heil Heilmann Heim Heinemann Heinrich Heinz
      Hinz Hirsch Hoffmann Höfer Holler Holm Holst Holz Holzer Hopf
      Jung Junge Junker Jürgens Kahl Kaiser Kalb Kammer Kamp Kämpfer
      Klemm Kluge Knapp Knauer Knecht Knoll Knopp Knorr Kober Köhler
      Kroner Krug Krüger Krull Kruse Kübler Kugler Kuhl Kühl Kuhlmann
      Langer Lanz Lauer Laufer Lauterbach Leber Lechner Lederer Lehmkuhl Lehner
      Lotz Lück Lücke Lüders Lüdtke Ludwig Luft Lukas Lutz Maas
      Melcher Melzer Mende Menge Menzel Mergel Merz Messner Metz Metzger
      Naumann Naundorf Nebel Neff Nehr Neubauer Neubert Neuhaus Neumann Neumeier
      Ott Otte Otten Otter Otto Pabst Pahl Pähle Palme Pankow
      Pflüger Pfordte Philipp Pohl Pöhler Pohlmann Pollak Polster Pommer Popp
      Reif Reiff Reim Reimann Reimer Reimers Rein Reindl Reinecke Reineke
      Reuther Rex Rhein Rhenius Ribbe Richert Richter Rick Rickert Rieck
      Sauter Schade Schäfer Schaller Schanz Scharf Schatz Scheel Scheer Scheffler
      Schubert Schuck Schüler Schulte Schultz Schulz Schulze Schumann Schütt Schütz
      Steinbach Steiner Steinke Steinmann Steinmetz Steller Stelzer Stenzel Stephan Stern
      Thiele Thiemann Thieme Thies Thoma Thomann Thomas Thomsen Tiede Tiemann
      Wagener Wagner Wahl Waibel Walch Wald Walden Waldmann Wallner Walter
      Wille Willer Willmann Wilms Wimmer Windisch Winkel Winkler Winter Winzer
      Ziese Zietz Zillmann Zimmer Zimmermann Zindler Zink Zinn Zobel Zöller
    `),
    towns: words(`
      Adlerwacht Ahornbrück Alpenkamm Bernsteinau Birkenholm Buchenfurt Dornenmark Eibenhorst Eisengrund Erlenhafen
      Falkenwacht Felsenkamm Fichtenfurt Fliederau Ginstermark Gletscherau Grauenfurt Habichtseck Hainhafen Heideholm
      Herbstbrück Kastanienau Kiefernwacht Kieselbrück Klippenmark Kranichholm Kupfergrund Lerchenwacht Lindenfurt Marmoreck
      Meisenkamm Nebelbrück Nordholm Pappelhafen Quarzbrück Rabenwacht Reiherfurt Schieferkamm Schilfholm Schlehenmark
      Silberwacht Sonnenholm Spechtfurt Sturmkamm Tannenhafen Ulmenbrück Wacholderau Weidenholm Windwacht Zedernmark
    `),
    clubPatterns: [
      'FC {town}',
      'SV {town}',
      'SC {town}',
      'TSV {town}',
      'VfL {town}',
      'VfB {town}',
      'Eintracht {town}',
      'Fortuna {town}',
      'Union {town}',
      'Viktoria {town}',
    ],
  },

  french: {
    first: words(`
      Abel Achille Adam Adel Adrien Aimé Alain Alban Albert Alexandre
      Alexis Alfred Alphonse Amaury Ambroise Anatole André Anicet Anselme Antoine
      Antonin Armand Arnaud Arsène Arthur Aubin Auguste Augustin Aurélien Axel
      Aymeric Baptiste Barnabé Barthélemy Basile Bastien Benjamin Benoît Bernard Bertrand
      Blaise Boris Brice Bruno Camille Carl Cédric Célestin César Charles
      Christian Christophe Claude Clément Colin Côme Corentin Cyprien Cyril Damien
      Daniel David Denis Didier Dimitri Dorian Dylan Edgar Edmond Édouard
      Élie Éloi Émeric Émile Émilien Emmanuel Enzo Éric Ernest Esteban
      Étienne Eugène Evan Fabien Fabrice Félix Fernand Flavien Florent Florian
      Francis Franck François Frédéric Gabin Gabriel Gaël Gaëtan Gaspard Gauthier
      Gautier Geoffroy Georges Gérald Gérard Germain Gervais Ghislain Gilbert Gilles
      Grégoire Grégory Guilhem Guillaume Gustave Guy Hadrien Hector Henri Hervé
      Hippolyte Honoré Hubert Hugo Hugues Ignace Isaac Isidore Ivan Jacques
      Jean Jérémie Jérémy Jérôme Joachim Joël Johan Jonathan Jordan Joseph
      Jules Julien Justin Kevin Kilian Lambert Laurent Lazare Léandre Léo
      Léon Léonard Léopold Liam Lilian Lionel Loïc Loris Louis Louka
      Luc Lucas Lucien Ludovic Maé Maël Malo Manuel Marc Marcel
      Marin Marius Martial Martin Mateo Mathias Mathis Mathieu Matis Matthieu
      Maurice Maxence Maxime Mehdi Melvin Michel Mickaël Mikaël Milan Milo
      Morgan Nabil Nathan Nathanaël Nelson Nicolas Nils Noa Noah Noé
      Noël Nolan Octave Olivier Omar Oscar Owen Pacôme Pascal Patrice
      Patrick Paul Philippe Pierre Pierrick Quentin Rafael Raphaël Raymond Régis
      Rémi Rémy Renaud René Richard Robert Robin Rodolphe Roger Roland
      Romain Romaric Roméo Romuald Ronan Ruben Sacha Samuel Sébastien Serge
      Séverin Simon Sofiane Stanislas Stéphane Sylvain Tanguy Théo Théodore Théophile
      Thibaud Thibault Thibaut Thierry Thomas Timéo Timothée Titouan Tom Tristan
      Ulysse Valentin Valère Valérien Victor Victorien Vincent Virgile Vivien Wilfried
      William Xavier Yanis Yann Yannick Yoann Yohan Yvan Yves Zacharie
    `),
    last: words(`
      Allard André Arnaud Aubert Aubry Auger Bailly Barbier Baron Barre
      Besson Bigot Blanchard Blanchet Blondel Bodin Bonneau Bonnet Boucher Bouchet
      Charles Charpentier Charrier Chauveau Chauvet Chauvin Chevalier Chollet Clément Clerc
      Devaux Didier Dijoux Doucet Dubois Dubreuil Duchêne Duclos Dufour Duhamel
      Fouquet Fournier François Gaillard Gallet Garnier Gasnier Gaudin Gauthier Gautier
      Goujon Gourdon Grand Grandjean Grange Granier Gras Gravier Grenier Grimaud
      Hébert Hénault Henri Hervé Hervieu Hubert Huet Huguet Humbert Imbert
      Lafond Lafont Lagarde Lagrange Laine Lallemand Lambert Lamotte Lamy Langlois
      Lécuyer Ledoux Leduc Lefebvre Lefèvre Lefort Lefranc Legendre Léger Legrand
      Lhomme Lièvre Loiseau Loisel Lombard Lorin Louvet Lucas Mahe Mahieu
      Martineau Marty Mary Masse Masson Mathis Maurel Maurice Maurin Maury
      Monnet Monnier Montagne Moreau Morel Morin Morvan Moulin Mounier Mouton
      Payen Pélerin Pelletier Pélissier Peltier Pépin Pérard Périer Périn Pernet
      Poisson Poitevin Pommier Poncelet Pons Portal Porte Potier Pottier Pouget
      Raguin Raimbault Rainaud Rameau Ranson Raoul Rapin Rateau Rault Ravier
      Reynaud Riaux Ribault Ribes Ribot Ricard Richard Richer Richet Rigaud
      Rollin Romain Rondeau Roques Rose Rosier Rossignol Rostaing Rouanet Rouault
      Ruel Ruelle Ruffin Sabatier Sabin Sabourin Saget Saillard Salles Salmon
      Servant Sevestre Sicard Sillard Siméon Simon Simonet Simonin Simonnet Sire
      Tarin Tassel Tassin Taupin Tavernier Teillet Tellier Terrier Tessier Texier
      Tixier Tonnelier Toublanc Touchard Touchet Tournay Tourneux Tournier Toussaint Toutain
      Valentin Valet Valette Valin Vallée Vallet Vallin Vallon Valois Vannier
      Viala Vialle Viard Vicaire Vidon Vieillard Viénot Vigne Vigneron Vignon
      Viot Viret Vital Vitet Vivet Vivien Vivier Voisin Voiturier Volant
    `),
    towns: words(`
      Aiguebrume Alberive Ambreval Ardoisemont Aubeclair Aulnebourg Azurport Beauvent Belbrume Belcime
      Bérival Boisbrume Briseport Cèdremont Ceriserive Champvent Chêneport Cimeclair Clairbrume Clairport
      Corailrive Courbrume Crêtevent Duneclair Écumeport Érablebourg Fauconmont Fougèrepré Frênebourg Givremont
      Grèveclair Hêtrebourg Irisrive Joncport Lauriermont Lavandecour Lierrebourg Lilaspré Luneport Maraisclair
      Merlecour Mousserive Nacreport Noisetbourg Ombrelac Ormebourg Perlerive Pivoinepré Sableport Saulelac
    `),
    clubPatterns: [
      'FC {town}',
      'AS {town}',
      'AC {town}',
      'SC {town}',
      'US {town}',
      'RC {town}',
      'Olympique {town}',
      'Stade {town}',
      'Étoile {town}',
      'Avenir {town}',
    ],
  },
};

/** Fictional name pools indexed by naming style. */
export const NAME_POOLS: Record<NameStyle, NamePool> = { ...BASE_NAME_POOLS, ...MORE_NAME_POOLS };

export interface TownFallback {
  readonly prefixes: readonly string[];
  readonly suffixes: readonly string[];
  readonly qualifiers: readonly string[];
}

const BASE_TOWN_FALLBACKS: Record<BaseNameStyle, TownFallback> = {
  turkish: {
    prefixes: words(`
      Ardıç Bakır Defne Doruk Gümüş İmbat Kıraç Lodos
      Martı Meltem Mercan Poyraz Sarp Sedir Şafak Yalçın
    `),
    suffixes: words('boğaz burun çayı hisar kıyı konak koru liman vadi yaka'),
    qualifiers: words('Yeni Kuzey Güney Doğu Batı Yukarı Aşağı Büyük'),
  },
  english: {
    prefixes: words(`
      Alder Bramble Briar Chalk Cinder Clover Copper Crag
      Dusk Ember Fallow Fern Flint Gorse Kestrel Rowan
    `),
    suffixes: words('combe crag fen haven hirst holm mere moor stead wich wold'),
    qualifiers: words('New North South East West Upper Lower Great'),
  },
  spanish: {
    prefixes: words(`
      Alba Castel Cendra Fuente Loma Monte Naval Peña
      Piedra Prado Río Roca Serra Sol Torre Val
    `),
    suffixes: words('brava brisa cendra clar cobre dauro lumbra luz mir mira nava valles verda zarza'),
    qualifiers: words('Nueva Alta Baja Gran Norte Sur Oriente Poniente'),
  },
  portuguese: {
    prefixes: words(`
      Alva Bel Brisa Cais Campo Castel Cerro Clara
      Doura Foz Lagoa Maré Mira Monte Ouro Ponte
    `),
    suffixes: words('brava cais clara lago largo maré mira rio serra vale vela verde'),
    qualifiers: words('Nova Alta Baixa Norte Sul Grande Leste Oeste'),
  },
  german: {
    prefixes: words(`
      Adler Ahorn Birken Buchen Dornen Eiben Erlen Falken
      Felsen Fichten Ginster Kiesel Kupfer Lerchen Nebel Silber
    `),
    suffixes: words('brück eck furt grund hafen holm kamm klamm mark wacht'),
    qualifiers: words('Neu Nord Süd Ost West Ober Unter Groß'),
  },
  french: {
    prefixes: words(`
      Aigue Albe Ambre Aube Aulne Azur Bel Bois
      Brise Cèdre Chêne Clair Faucon Givre Laurier Saule
    `),
    suffixes: words('bourg brume cime cour lac port pré rive roche val vent'),
    qualifiers: words('Nouveau Haut Bas Nord Sud Grand Petit Val'),
  },
};

const TOWN_FALLBACKS: Record<NameStyle, TownFallback> = { ...BASE_TOWN_FALLBACKS, ...MORE_TOWN_FALLBACKS };

const SHORT_WORD_MAP: Record<string, string> = {
  United: 'Utd',
  Athletic: 'Ath',
  Wanderers: 'Wdrs',
  Atlético: 'Atl.',
  Deportivo: 'Dep.',
  Sporting: 'Sp.',
  Eintracht: 'Eint.',
  Viktoria: 'Vik.',
  Olympique: 'Ol.',
  Stade: 'St.',
  Demirspor: 'Demir',
};

const STRIP_SHORT_TOKENS = new Set([
  'SK', 'FK', 'FC', 'AFC', 'CF', 'CD', 'UD', 'SD', 'SC', 'GD', 'AD',
  'SV', 'TSV', 'VfL', 'VfB', 'AS', 'AC', 'US', 'RC', 'Balompié',
  'SS', 'PAS', 'AO', 'AE', 'APO', 'KV', 'KSC', 'KFC', 'KRC', 'KVC',
]);

const ABBR_SKIP_TOKENS = new Set([
  'FC', 'AFC', 'SC', 'SK', 'FK', 'CF', 'CD', 'UD', 'SD', 'RC',
  'AC', 'AS', 'US', 'GD', 'AD', 'SV', 'TSV', 'VFL', 'VFB',
  'DE', 'LA', 'LE', 'EL', 'DA', 'DO', 'DOS', 'DAS',
  'SS', 'PAS', 'AO', 'AE', 'APO', 'KV', 'KSC', 'KFC', 'KRC', 'KVC', 'DI', 'DEL',
]);

const SPECIAL_FOLD: Record<string, string> = {
  ı: 'I',
  İ: 'I',
  ß: 'SS',
  ẞ: 'SS',
  æ: 'AE',
  Æ: 'AE',
  œ: 'OE',
  Œ: 'OE',
  ø: 'O',
  Ø: 'O',
  ł: 'L',
  Ł: 'L',
  đ: 'D',
  Đ: 'D',
  ð: 'D',
  Ð: 'D',
  þ: 'TH',
  Þ: 'TH',
};

function foldToAsciiUpper(input: string): string {
  let mapped = '';
  for (const ch of input) {
    const rep = SPECIAL_FOLD[ch];
    mapped += rep !== undefined ? rep : ch;
  }
  return mapped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/** Generates a male first name and surname for the given style. */
export function personName(style: NameStyle, rng: Rng): { firstName: string; lastName: string } {
  const pool = NAME_POOLS[style];
  return {
    firstName: rng.pick(pool.first),
    lastName: rng.pick(pool.last),
  };
}

/**
 * Picks an unused fictional town name for the given style, records it in `used`,
 * and falls back to style-appropriate composed names once the base list is exhausted.
 */
export function townName(style: NameStyle, rng: Rng, used: Set<string>): string {
  const pool = NAME_POOLS[style];
  const available = pool.towns.filter((town) => !used.has(town));
  if (available.length > 0) {
    const chosen = rng.pick(available);
    used.add(chosen);
    return chosen;
  }

  const fb = TOWN_FALLBACKS[style];
  for (let attempt = 0; attempt < 64; attempt++) {
    const prefix = rng.pick(fb.prefixes);
    const suffix = rng.pick(fb.suffixes);
    if (prefix.toLowerCase() === suffix.toLowerCase()) continue;
    const composed = `${prefix}${suffix}`;
    if (!used.has(composed)) {
      used.add(composed);
      return composed;
    }
  }

  const pLen = fb.prefixes.length;
  const sLen = fb.suffixes.length;
  const pOffset = rng.int(0, pLen - 1);
  const sOffset = rng.int(0, sLen - 1);
  for (let pi = 0; pi < pLen; pi++) {
    const prefix = fb.prefixes[(pi + pOffset) % pLen];
    if (prefix === undefined) continue;
    for (let si = 0; si < sLen; si++) {
      const suffix = fb.suffixes[(si + sOffset) % sLen];
      if (suffix === undefined || prefix.toLowerCase() === suffix.toLowerCase()) continue;
      const composed = `${prefix}${suffix}`;
      if (!used.has(composed)) {
        used.add(composed);
        return composed;
      }
    }
  }

  const qLen = fb.qualifiers.length;
  const tLen = pool.towns.length;
  const qOffset = rng.int(0, qLen - 1);
  const tOffset = rng.int(0, tLen - 1);
  for (let qi = 0; qi < qLen; qi++) {
    const qualifier = fb.qualifiers[(qi + qOffset) % qLen];
    if (qualifier === undefined) continue;
    for (let ti = 0; ti < tLen; ti++) {
      const base = pool.towns[(ti + tOffset) % tLen];
      if (base === undefined) continue;
      const composed = `${qualifier} ${base}`;
      if (!used.has(composed)) {
        used.add(composed);
        return composed;
      }
    }
  }

  const base = rng.pick(pool.towns);
  const qualifier = rng.pick(fb.qualifiers);
  let n = 2;
  while (true) {
    const candidate = `${qualifier} ${base} ${n}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    n++;
  }
}

/** Builds a fictional club full name and compact short name from a town and style. */
export function clubName(
  style: NameStyle,
  town: string,
  rng: Rng,
): { name: string; shortName: string } {
  const pattern = rng.pick(NAME_POOLS[style].clubPatterns);
  const name = pattern.replace('{town}', town);
  const compact = name.replace(' İdman Yurdu', ' İY');
  const tokens = compact.split(/\s+/);
  const kept = tokens.filter((tok) => !STRIP_SHORT_TOKENS.has(tok));
  const shortened = (kept.length > 0 ? kept : tokens)
    .map((tok) => SHORT_WORD_MAP[tok] ?? tok)
    .join(' ');
  const shortName = shortened.length > 0 && shortened.length <= name.length ? shortened : town;
  return { name, shortName };
}

/**
 * Generates a unique 3-letter uppercase ASCII (A-Z) club abbreviation with
 * accents folded (including Turkish letters) and adds it to `used`.
 */
export function clubAbbr(name: string, used: Set<string>): string {
  const folded = foldToAsciiUpper(name);
  const tokens = folded.split(/[^A-Z]+/).filter((t) => t.length > 0);
  const mainTokens = tokens.filter((t) => !ABBR_SKIP_TOKENS.has(t));
  const active = mainTokens.length > 0 ? mainTokens : tokens;

  let primary = '';
  for (const tok of active) {
    if (tok.length > primary.length) primary = tok;
  }

  const allLetters = tokens.join('');
  const candidates: string[] = [];

  const pushIfValid = (raw: string): void => {
    if (raw.length === 3 && /^[A-Z]{3}$/.test(raw)) {
      candidates.push(raw);
    }
  };

  if (primary.length >= 3) {
    pushIfValid(primary.slice(0, 3));
  }

  if (tokens.length >= 3) {
    const t0 = tokens[0] ?? '';
    const t1 = tokens[1] ?? '';
    const t2 = tokens[2] ?? '';
    pushIfValid(t0.charAt(0) + t1.charAt(0) + t2.charAt(0));
  }

  if (active.length >= 2) {
    const a0 = active[0] ?? '';
    const a1 = active[1] ?? '';
    if (a0.length >= 2 && a1.length >= 1) {
      pushIfValid(a0.slice(0, 2) + a1.charAt(0));
    }
    if (a0.length >= 1 && a1.length >= 2) {
      pushIfValid(a0.charAt(0) + a1.slice(0, 2));
    }
  }

  if (primary.length >= 2) {
    for (const tok of tokens) {
      if (tok !== primary && tok.length >= 1) {
        pushIfValid(primary.slice(0, 2) + tok.charAt(0));
        pushIfValid(tok.charAt(0) + primary.slice(0, 2));
      }
    }
  }

  for (let i = 1; i < primary.length - 1; i++) {
    for (let j = i + 1; j < primary.length; j++) {
      pushIfValid(primary.charAt(0) + primary.charAt(i) + primary.charAt(j));
    }
  }

  if (allLetters.length >= 3) {
    pushIfValid(allLetters.slice(0, 3));
    for (let i = 1; i < allLetters.length - 1; i++) {
      for (let j = i + 1; j < allLetters.length; j++) {
        pushIfValid(allLetters.charAt(0) + allLetters.charAt(i) + allLetters.charAt(j));
      }
    }
  }

  for (const cand of candidates) {
    if (!used.has(cand)) {
      used.add(cand);
      return cand;
    }
  }

  const p0 = primary.charAt(0) || allLetters.charAt(0) || 'A';
  const p1 = primary.charAt(1) || allLetters.charAt(1) || 'X';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  for (let k = 0; k < 26; k++) {
    const cand = p0 + p1 + alphabet.charAt(k);
    if (!used.has(cand)) {
      used.add(cand);
      return cand;
    }
  }

  for (let j = 0; j < 26; j++) {
    for (let k = 0; k < 26; k++) {
      const cand = p0 + alphabet.charAt(j) + alphabet.charAt(k);
      if (!used.has(cand)) {
        used.add(cand);
        return cand;
      }
    }
  }

  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 26; j++) {
      for (let k = 0; k < 26; k++) {
        const cand = alphabet.charAt(i) + alphabet.charAt(j) + alphabet.charAt(k);
        if (!used.has(cand)) {
          used.add(cand);
          return cand;
        }
      }
    }
  }

  throw new RangeError('All 17576 3-letter club abbreviations are exhausted');
}
