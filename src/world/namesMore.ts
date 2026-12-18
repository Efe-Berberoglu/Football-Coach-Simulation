/**
 * Additional procedural fictional name pools, town fallbacks, stadium patterns,
 * league names, and domestic cup names for five extra cultural styles.
 */

import type { NamePool, TownFallback } from './names';

/** Additional cultural naming styles extending the base NameStyle set. */
export type MoreNameStyle = 'italian' | 'arabic' | 'greek' | 'dutch' | 'american';

/** All additional naming styles in canonical order. */
export const MORE_NAME_STYLES: readonly MoreNameStyle[] = [
  'italian',
  'arabic',
  'greek',
  'dutch',
  'american',
];

function words(raw: string): readonly string[] {
  return raw.trim().split(/\s+/);
}

/** Fictional name pools indexed by extended naming style. */
export const MORE_NAME_POOLS: Record<MoreNameStyle, NamePool> = {
  italian: {
    first: words(`
      Achille Adamo Adolfo Adriano Agostino Alberto Aldo Alessandro Alessio Alfonso
      Alfredo Amedeo Andrea Angelo Anselmo Antonio Armando Arnaldo Arturo Attilio
      Augusto Aurelio Bartolomeo Basilio Battista Benedetto Beniamino Bernardo Biagio Bruno
      Camillo Carlo Carmelo Carmine Celestino Cesare Ciro Claudio Clemente Corrado
      Cosimo Costantino Cristian Cristiano Damiano Daniele Danilo Dante Dario Davide
      Demetrio Diego Dino Domenico Donato Duilio Edmondo Edoardo Egidio Elia
      Elio Emanuele Emilio Enea Ennio Enrico Enzo Ercole Ermanno Ernesto
      Ettore Eugenio Ezio Fabiano Fabio Fabrizio Fausto Federico Felice Ferdinando
      Ferruccio Filippo Flavio Fortunato Francesco Franco Fulvio Gabriele Gaetano Gaspare
      Gennaro Gerardo Germano Giacinto Giacomo Giancarlo Gianfranco Gianluca Gianmarco Gianni
      Gino Gioele Giorgio Giovanni Giulio Giuseppe Goffredo Graziano Gregorio Guglielmo
      Guido Gustavo Iacopo Ignazio Ilario Isidoro Italo Ivan Ivano Jacopo
      Lamberto Lapo Leandro Leonardo Leone Leopoldo Libero Lino Livio Lorenzo
      Loris Luca Luciano Lucio Ludovico Luigi Manuele Marcello Marco Mariano
      Marino Mario Martino Massimiliano Massimo Matteo Mattia Maurizio Mauro Michele
      Mirko Moreno Nadir Natale Nazareno Nello Nicola Nicolò Nino Orazio
      Orlando Osvaldo Ottavio Paolo Pasquale Patrizio Pietro Raffaele Raimondo Renato
      Renzo Riccardo Roberto Rodolfo Romano Romeo Ruggero Salvatore Samuele Sandro
      Saverio Sebastiano Sergio Silvano Silvio Simone Stefano Teodoro Tiberio Tiziano
      Tommaso Tullio Ubaldo Ugo Umberto Valerio Valter Vasco Vincenzo Vittorio
    `),
    last: words(`
      Abate Accardi Adami Agostini Aiello Alberti Alessi Alfieri Altieri Amato
      Ambrosi Andreoli Anelli Angeli Anselmi Antonelli Arcuri Arena Arrighi Azzolini
      Bacci Baldi Baldini Bandini Barbieri Barone Bartoli Basile Bassi Battaglia
      Belli Bellini Beltrami Benedetti Bernardi Berti Bertini Biagi Bianchi Bianco
      Biondi Bonetti Borelli Borghi Boschi Brambilla Brandi Bresciani Brunelli Brunetti
      Bruni Bruno Bruschi Bucci Calabrese Callegari Calvi Camilli Campagna Canale
      Capelli Caputo Carbone Cardini Carli Carnevale Carraro Caruso Casadei Casale
      Casini Castagna Castelli Catalano Cattaneo Cavalli Ceccarelli Cecchi Celli Cerri
      Cesari Chiari Ciani Cimino Cipriani Cirillo Clemente Colombo Colucci Conte
      Conti Coppola Corona Corradi Corsi Cortese Costa Costantini Crespi Croce
      Cuomo Curti Damiani Danesi Donati Drago Esposito Fabbri Fabiani Falco
      Falcone Fantini Farina Fedele Ferrara Ferrari Ferraro Ferretti Ferri Filippi
      Fiore Fiorini Fontana Forte Foschi Franchi Fumagalli Fusco Galli Gallo
      Gamba Garofalo Gatti Gentile Giannini Giordano Giorgi Giuliani Giusti Grassi
      Grasso Graziani Greco Grillo Grosso Guerra Guidi Innocenti Iorio Lanza
      Leone Leoni Liguori Lombardi Lombardo Longo Lorenzi Lucchesi Luciani Lupi
      Maggi Magni Manfredi Mantovani Marchetti Mariani Marinelli Marini Marino Marotta
      Marra Martelli Martinelli Martini Mazza Molinari Monaco Montanari Monti Morandi
      Morelli Moretti Moro Motta Naldi Nardi Natale Negri Neri Nobile
      Novelli Oliva Olivieri Orlando Orsi Orsini Pace Padovani Pagani Pagano
      Palma Palmieri Palumbo Paoletti Paoli Parisi Parodi Pasini Pasquale Pastore
      Pavan Pavesi Pellegrini Pepe Perini Perna Perrone Pesce Petrelli Petrucci
      Piazza Piccolo Pini Pinna Pinto Piras Pisani Poggi Poli Pozzi
      Prati Pugliese Raimondi Ranieri Ratti Reale Ricci Rinaldi Riva Rizzo
      Rocca Rocchi Romagnoli Romani Romano Romeo Rosa Rosati Rossetti Rossi
      Rossini Rota Rubino Ruggieri Russo Sabatini Sacchi Sala Salvi Sanna
      Santini Santoro Sarti Sartori Sassi Savini Scala Scotti Serafini Serra
      Silvestri Simoni Soldati Sorrentino Spada Spina Spinelli Stefani Stella Taddei
      Tarantino Tedeschi Tedesco Testa Tiberi Tomasi Tonelli Torelli Toscano Tosi
      Trevisan Tucci Turco Urbani Urso Vaccaro Valente Valentini Valeri Valli
      Vannini Vassallo Vecchi Ventura Venturi Veronesi Vianello Villa Villani Vinci
      Viola Visconti Vitale Vitali Viviani Volpe Volpi Zamboni Zanelli Zorzi
    `),
    towns: words(`
      Albabrina Albavento Ambracosta Ambravalle Azzurrolido Azzurromira Belcorallo Belmarmo Brezzaonda Brezzaporto
      Brinacolle Brinalago Campobrezza Campocorallo Castelbrina Castelcorallo Castellauro Cedrocolle Cedrovalle Chiarobrezza
      Chiarolido Cimabrava Cimavento Colleambra Collecorallo Collemirto Corallolido Coralloriva Costabrina Costamirto
      Falcomira Falcoriva Farobrina Farovento Fontebrezza Fontecorallo Gigliolago Giglioporto Lagobrina Lagomirto
      Lauroporto Laurovalle Lidobrezza Lidomarmo Marmovalle Mirtobrina Mirtovalle Montebrezza Montecorallo Nebbiaporto
      Olivobrina Ondachiara Pietrabrezza Rameriva Salicelido
    `),
    clubPatterns: [
      'AC {town}',
      'AS {town}',
      'US {town}',
      'SS {town}',
      'FC {town}',
      '{town} Calcio',
      'Virtus {town}',
      'Atletico {town}',
      'Pro {town}',
      'Aurora {town}',
    ],
  },

  arabic: {
    first: words(`
      Aamir Abbas Abdulaziz Abdulbari Abdulhadi Abdulhakim Abdulhamid Abdulkarim Abdullah Abdulmajid
      Abdulmalik Abdulmohsen Abdulrahman Abdulrazzaq Abdulsalam Abdulwahab Adel Adham Adnan Ahmad
      Akram Alaa Ali Amin Amir Amjad Ammar Amr Anas Anwar
      Aref Asad Ashraf Asim Ayman Ayyub Aziz Azzam Badr Bahaa
      Bakr Bandar Baraa Basel Bashar Bashir Basim Bassam Bilal Burhan
      Dagher Dhari Diya Ehab Eisa Emad Essam Fadi Fahad Faisal
      Fakhri Falah Farhan Farid Faris Farouk Fathi Fawaz Fawzi Fayez
      Firas Fuad Ghaith Ghalib Ghanem Ghassan Ghazi Habib Hadi Hafiz
      Haidar Haitham Hakam Hakim Hamad Hamdan Hamed Hamid Hammad Hamoud
      Hamza Hani Harith Harun Hasan Hashim Hassan Hatem Hazem Hisham
      Hossam Humam Hussein Ibrahim Idris Ihsan Ilyas Imad Imran Ishaq
      Iskandar Ismail Iyad Izzat Jaber Jafar Jalal Jamal Jamil Jassim
      Jawad Jubran Kamel Karam Karim Khalid Khalifa Khalil Khattab Kinan
      Laith Latif Luay Luqman Maaz Mahdi Maher Mahmoud Majed Makram
      Malik Mamdouh Manea Mansour Marwan Mashari Masoud Mazen Meshaal Moath
      Mohammed Mohannad Mohsen Mubarak Mufleh Muhib Mujahid Mukhtar Munir Murad
      Musa Musab Musaid Mustafa Mutab Mutaz Mutlaq Nabil Nader Naeem
      Naji Najib Nashat Nasir Nasser Nawaf Nayef Nizar Nour Obaid
      Omar Omran Osama Othman Qasim Qusay Rabee Radi Raed Rafiq
      Rahim Rakan Rami Ramzi Rashad Rashid Rayyan Rida Saad Sabir
      Sabri Sadiq Saeed Safwan Saher Saif Sajid Saleh Salem Salman
      Samer Sami Samir Saud Shadi Shafiq Shaker Sharif Suhail Sulaiman
      Sultan Taha Tahir Talal Tamer Tamim Tariq Tawfiq Thamer Turki
      Ubaid Wael Wahid Waleed Wasim Yahya Yaqub Yasin Yasser Yazan
      Younes Yousef Yunus Zaid Zain Zakaria Zaki Zayd Ziyad Zuhair
    `),
    last: words(`
      Abadi Abalkhail Abbasi Adawi Ahmadi Ajaji Ajlan Ajmi Alami Alawi
      Amari Amoudi Amri Anazi Anbari Ansari Aqeel Arfaj Arifi Arishi
      Ashour Asiri Askar Asmari Assaf Atawi Ateeq Attar Attas Awad
      Awaji Awfi Ayyash Babtain Badawi Badran Bahri Bajaber Bakhit Bakri
      Balawi Balhareth Balushi Banaja Banawi Barakat Barghash Barjas Baroudi Bashiri
      Basri Bawazir Bishri Buhairi Bukhari Buqami Burayk Dabbagh Daham Dahlan
      Dahmani Dakhil Damigh Darwish Dawsari Dayel Dhafiri Dhaheri Duaij Dughaither
      Dukheil Fadhli Fadil Fahmi Fakieh Faleh Faqih Faraj Farhan Farhoud
      Farisi Farraj Fawzan Fayad Fayyadh Felemban Ghabban Ghafiri Ghamdi Ghanem
      Gharbi Gharib Ghazali Ghazwani Ghofaili Haddad Hadhrami Hadidi Haidari Hajjar
      Hajri Hakami Halawani Hamadi Hamdan Hammadi Hanafi Harbi Hariri Harithi
      Harthi Hasani Hashimi Hassoun Hawari Hawiti Hawsawi Hazazi Hazmi Hijazi
      Hilali Hoshan Humaidan Humaidi Husaini Idrisi Jabri Jadaani Jafari Jahdali
      Jamjoom Jammaz Janahi Janbi Jarallah Jarbou Jarrah Jasser Jawhari Jaziri
      Jifri Johani Jubairi Juhani Juwair Kaabi Kadasah Kalbani Kariri Kashgari
      Kattan Khafaji Khalaf Khaldi Khalidi Khamis Khatib Khayyat Khudairi Khulaifi
      Khuwaiter Kilani Kinani Kindi Kubaisi Kuwari Lahidan Lami Lihyani Maamari
      Mabrouk Madani Madkhali Maghrabi Mahfouz Maimani Majrashi Malibari Maliki Malki
      Mandil Mannai Mansouri Marghalani Marri Marzouqi Matari Matrouk Mazroui Mersal
      Mimish Mohaisen Mohanna Mosleh Mubarki Mudaifer Mufarreh Muhairi Muheisen Munajjed
      Munawar Munif Muqbil Muqrin Murshid Musallam Mutairi Mutawa Muwallad Muzaini
      Nabhani Naghi Nahdi Naimi Najjar Najmi Namlah Nashar Nashmi Nasif
      Nassar Nazer Nimr Nofal Nuaimi Nufai Numan Nusair Obaidi Obeikan
      Omairi Omari Otaibi Owaidah Owais Qadhi Qahtani Qaisi Qallaf Qarawi
      Qarni Qasabi Qashqari Qasimi Qattan Qubaisi Quraishi Qusaybi Rabah Radwan
      Rahbi Rahimi Rahmani Rajab Ramadan Rashidi Rawaf Rawahi Rawi Rifai
      Rihani Rizqi Rubaie Rubaish Ruhaimi Rumaih Rumaithi Rumayyan Ruqai Rushaid
      Ruwaili Saadi Saadoun Sabbagh Sabban Sadhan Saeedi Safadi Sahli Saidi
      Saifi Sairafi Sajini Salama Salloum Samdani Samman Sanad Saqr Sarhan
      Sarraj Sayigh Sayyar Sebai Shaban Shabibi Shaddad Shahin Shahrani Shahri
      Shaibani Shalabi Shalan Shalhoub Shammari Shamsan Shamsi Shanbari Sharafi Sharari
      Sharifi Sharqi Shatri Shawqi Shaybani Shehabi Shehhi Shehri Shibli Shihabi
      Shobokshi Shubaili Shukri Shumaimri Sibai Siddiqi Silmi Simsim Sindi Siraj
      Siyabi Subaie Sudairi Sufyani Suhaibani Suhaimi Sulaimani Sulami Sumairi Sunaid
      Suwaidan Suwaidi Suwailem Tabari Taifi Takrouni Tamimi Tarabzoni Tashkandi Tawil
      Tayyar Thabit Thaqafi Thubaiti Thunayan Tihami Turabi Tuwaijri Tuwairqi Uqaili
      Uraibi Wahbi Wahdan Wardi Wasfi Waziri Wazzan Wohaibi Yafi Yamani
      Yami Yaqoubi Yateem Zaben Zabidi Zagzoog Zaher Zahid Zahran Zahrani
      Zaidan Zaidi Zainal Zaini Zaitoun Zamil Zamzami Zanati Zaqzouq Zarrouk
      Zawawi Zaydan Zayyat Ziani Zoubi Zuhairi Zuhdi Zuhri Zuraiqi Zwaid
    `),
    towns: words(`
      Aynbarq Aynmarjan Aynnakhl Aynraml Badrmina Badrnoor Badrwaha Bahrfajr Bahrmarjan Bahrnajm
      Darfajr Darmarjan Darnakhl Darsahel Dhahabmina Dhahabraml Dhahabwaha Fajrghadir Fajrhisn Fajrmina
      Fajrwadi Ghadirnoor Ghadirraml Hisnbahr Hisnfajr Hisnnajm Hisnraml Jabalbarq Jabalmarjan Jabalnoor
      Lulumina Lulusahel Marjanbahr Marjanmina Marjanwadi Najmfajr Najmhisn Najmwaha Nakhlghadir Nakhlrawd
      Nakhlwadi Nasimmina Nasimsahel Noorghadir Noorqasr Qamarhisn Qamarraml Qamarwadi Qasrmarjan Qasrnoor
      Ramlghadir Rawdfajr Saqrhisn Saqrqasr Shamswaha
    `),
    clubPatterns: [
      '{town} FC',
      '{town} Club',
      '{town} SC',
      'Nady {town}',
      'Nadi {town}',
      '{town} Sporting',
      '{town} Athletic',
      'Fursan {town}',
      'Nujum {town}',
      'Riyadi {town}',
    ],
  },

  greek: {
    first: words(`
      Achilleas Adamantios Agamemnon Agathoklis Agis Aineias Alekos Alexandros Alexis Alkiviadis
      Anargyros Anastasios Anastasis Andreas Angelos Aniketos Anthimos Antonios Antonis Apollonas
      Apostolis Apostolos Argyris Aris Aristarchos Aristeidis Aristotelis Arsenios Artemios Artemis
      Athanasios Avgerinos Avraam Babis Charalampos Charilaos Charis Christodoulos Christoforos Christos
      Chrysanthos Chrysostomos Damianos Daniil Dimitrios Dimitris Dimos Dimosthenis Dionysios Dionysis
      Dorotheos Efstathios Efstratios Efthymios Efthymis Ektoras Eleftherios Emmanouil Epameinondas Ermis
      Evangelos Evgenios Evripidis Faidon Fanis Fanourios Filimon Filippos Fokion Fotios
      Fotis Gavriil Georgios Gerasimos Giannis Giannos Giorgos Grigorios Grigoris Haris
      Iakovos Iasonas Ignatios Ilias Ioakim Ioannis Iordanis Iraklis Isidoros Kallinikos
      Kleanthis Klearchos Kleomenis Konstantinos Kosmas Kostas Kostis Koulis Kyriakos Kyros
      Labros Lampros Lazaros Leandros Lefteris Leonidas Loukas Lykourgos Lysandros Makis
      Manolis Manos Manthos Marinos Marios Markos Matthaios Meletios Menelaos Michail
      Michalis Miltiadis Miltos Minas Miron Myron Nektarios Nestoras Nikandros Nikiforos
      Nikitas Nikolaos Nikolas Nikos Odysseas Omiros Orestis Orfeas Panagiotis Panos
      Pantelis Paraskevas Paris Paschalis Pavlos Periklis Petros Platon Polychronis Praxitelis
      Prokopios Prokopis Rafail Rigas Sakis Savvas Serafeim Simos Sokratis Sotirios
      Sotiris Spyridon Spyros Stamatios Stamatis Stathis Stavros Stefanos Stelios Stergios
      Stratos Stylianos Symeon Takis Tasos Tassos Thalis Thanasis Thanos Themistoklis
      Theodoros Theodosis Theofanis Theofilos Theoklitos Thodoris Thomas Thrasyvoulos Timoleon Timotheos
      Triantafyllos Tryfon Vaggelis Valentinos Vangelis Vasileios Vasilis Viktoras Vlasios Vlasis
      Xenofon Yannis Yiorgos Zacharias Zafeiris Zisimos Zisis Zois Zosimas Zotos
    `),
    last: words(`
      Adamidis Adamopoulos Agapitos Alexakis Alexandridis Alexandrou Alexiou Alexopoulos Alvanos Amanatidis
      Anagnostakis Anagnostopoulos Anagnostou Anastasiadis Anastasiou Anastasopoulos Andreadis Andreopoulos Andreou Andrikopoulos
      Androulakis Angelakis Angelidis Angelopoulos Antonakis Antoniadis Antoniou Antonopoulos Apostolakis Apostolidis
      Apostolopoulos Apostolou Argyrakis Argyriou Argyropoulos Argyros Arvanitakis Arvanitis Asimakopoulos Aslanidis
      Athanasiadis Athanasiou Athanasopoulos Avgerinos Avramidis Avramopoulos Bakas Bakirtzis Bakolas Balafas
      Balaskas Ballas Baltas Barbas Batzios Bikas Biniaris Bitzios Bournazis Bousios
      Chalaris Chalkiadakis Chalkias Charalampidis Charalampous Charisis Chatzakis Chatzidakis Chatzigiannis Chatzikostas
      Chatzinikolaou Chatzis Chatzopoulos Chiotis Chondros Christakis Christidis Christodoulou Christoforidis Christopoulos
      Christou Chronis Chronopoulos Chrysafis Chrysanthou Damianidis Damianou Daniilidis Daskalakis Daskalopoulos
      Deligiannis Delis Demertzis Diamantakis Diamantidis Diamantopoulos Diamantis Dimakis Dimitrakakis Dimitriadis
      Dimitriou Dimitropoulos Dimopoulos Dimou Dionysiou Doukas Drakakis Drakopoulos Drakos Drosos
      Efstathiou Efstratiou Efthymiou Eleftheriadis Eleftheriou Emmanouilidis Evangelidis Evangelopoulos Evangelou Fakinos
      Fanourakis Farmakis Filippakis Filippidis Filippou Floros Fotiadis Fotiou Fotopoulos Frangakis
      Frangos Galanakis Galanis Galanopoulos Gavalas Gavriilidis Georgakakis Georgakopoulos Georgantas Georgiadis
      Georgiou Georgopoulos Gerakaris Gerasimou Giannakakis Giannakis Giannakopoulos Giannopoulos Giannoulis Gkikas
      Gogos Goulas Grigorakis Grigoriadis Grigoriou Grigoropoulos Iakovakis Iakovidis Iakovou Ignatiadis
      Iliadis Iliopoulos Ioakimidis Ioannidis Ioannou Iordanidis Kafetzis Kakavas Kalogerakis Kalogeropoulos
      Kalogiannis Kamaras Kanakis Kanellakis Kanellopoulos Kanellos Kapetanakis Karagiannis Karaiskos Karakostas
      Karalis Karamanos Karamitros Karanikolas Karapanos Karatzas Kardaras Karellis Karvelas Karydis
      Kasapis Kastanis Katsaros Katsikas Katsoulis Kavvadias Kazantzis Kefalas Keramidas Kitsos
      Kokkinakis Kokkinos Kokolakis Koliopoulos Kollias Kolovos Komninos Kondylis Konstantakis Konstantinidis
      Konstantinou Konstantopoulos Kontogiannis Kontos Korfiatis Koromilas Kosmidis Kostakis Kostaras Kostopoulos
      Kotsis Kotsopoulos Koufos Koulouris Kourakis Kouris Koutsaftis Koutsoukos Kouvaris Kritikos
      Kyprianou Kyriakakis Kyriakidis Kyriakopoulos Kyriakou Kyriazis Ladas Lagos Lamprakis Lamprou
      Laskaris Lazaridis Lazarou Lekkas Leontakis Leontiadis Leventis Liakos Liapis Lignos
      Linardos Livanos Logothetis Loukakis Loukas Loukopoulos Lymperis Lyras Maglaras Makridis
      Makris Makropoulos Malamas Malliaris Maniatis Manolakis Manolopoulos Manousakis Manousos Maragkos
      Marakis Margaritis Marinos Markakis Markopoulos Markou Maroulis Mastoras Matthaiou Mavrakis
      Mavridis Mavromatis Mavros Melas Meletiou Melissas Menegakis Messinis Michailidis Michalakis
      Michalopoulos Michas Miliaras Miliotis Mitrakos Mitropoulos Mitsis Mitsopoulos Moraitis Mouratidis
      Moustakas Mylonas Nanos Nastos Natsis Nearchou Nikiforidis Nikitas Nikolaidis Nikolakis
      Nikolaou Nikolopoulos Nomikos Oikonomidis Oikonomou Orfanakis Orfanos Pagonis Pallis Panagakis
      Panagiotakis Panagiotidis Panagiotopoulos Panagiotou Panagopoulos Pantazis Pantelakis Pantelidis Papachristou Papadakis
      Papadatos Papadimitriou Papadopoulos Papageorgiou Papagiannis Papakostas Papanikolaou Papantoniou Papapetrou Papathanasiou
      Papavasileiou Papazoglou Pappas Paraskevaidis Paraskevakis Pardalis Paschalis Patelis Paterakis Pavlakis
      Pavlidis Pavlopoulos Pavlou Pelekanos Perakis Perdikis Petrakis Petridis Petropoulos Petrou
      Plakas Platis Politis Polychronakis Polychronidis Polyzos Pournaras Prapas Prokopiou Psaras
      Raftopoulos Rallis Rammos Raptis Ravanis Rigakis Rigas Rigopoulos Rizos Roditis
      Romanos Roussis Roussos Saitis Sakellariou Sakellaris Samiotis Sarafis Sarantakis Sarantis
      Sardelis Sarris Savvakis Savvidis Seretis Siderakis Sideris Sidiropoulos Sifakis Sigalas
      Simeonidis Simopoulos Skalkos Sklavos Skordas Skordilis Skoulas Skouras Skouteris Sofianos
      Sotirakis Sotiriadis Sotiriou Sotiropoulos Souliotis Spanakis Spanos Spiliopoulos Spiliotis Spyridakis
      Spyridis Spyropoulos Spyrou Stamatakis Stamatiadis Stamatiou Stamatis Stamatopoulos Stamoulis Stathakis
      Stathis Stathopoulos Stavrakakis Stavrakis Stavridis Stavrinos Stavropoulos Stavrou Stefanakis Stefanidis
      Stefanopoulos Stefanou Stergiadis Stergiou Stratakis Stratis Stylianidis Stylianou Symeonidis Syrigos
      Tampakis Tasiopoulos Tasopoulos Tatsis Terezakis Terzakis Terzidis Terzis Thalassinos Thanopoulos
      Theodorakis Theodoridis Theodoropoulos Theodorou Theodosiadis Theodosiou Theofanidis Theofanous Theofilou Thomopoulos
      Tolis Touloumis Triantafyllakis Triantafyllidis Triantafyllou Troullinos Tryfonidis Tsakiris Tsakos Tsalikis
      Tsanakas Tsaparas Tsaras Tsekouras Tselepis Tselikas Tsiakas Tsiaras Tsiknas Tsilis
      Tsimas Tsionis Tsirikos Tsironis Tsokas Tsolakidis Tsolakis Tsolis Tsompanidis Tsoukalas
      Tsoumanis Tsouras Tzanakis Tzanetakis Tzanis Tzavaras Tzavelas Tzimas Tzortzakis Tzortzis
      Vafeiadis Vagenas Vakalopoulos Valavanis Valsamis Vamvakas Vardakis Vardis Varellas Varnavas
      Varveris Vasilakis Vasilakos Vasileiadis Vasileiou Vasilopoulos Vatistas Vavourakis Velentzas Velissariou
      Venetis Ventouris Vergakis Vergis Verros Vidalis Vlachakis Vlachopoulos Vlachos Vlasakis
      Vlasis Vlastos Vogiatzakis Vogiatzis Voliotis Voudouris Voulgarakis Voulgaris Vourakis Voutsinas
      Vrettakos Vrettos Xanthakis Xanthopoulos Xanthos Xenakis Xenidis Xenopoulos Xenos Xydakis
      Xydis Yfantis Zacharakis Zachariadis Zachariou Zacharopoulos Zafeirakis Zafeiriadis Zafeiriou Zafeiropoulos
      Zafeiris Zampetakis Zampetas Zanakis Zannis Zarkadas Zavras Zervakis Zervos Zikos
      Zisimopoulos Zisis Zografakis Zografos Zois Zotos Zoulas Zoumboulis Zournatzis Zygouris
    `),
    towns: words(`
      Aetokastro Aetolimani Aetopyrgos Aktifaros Aktiormos Alkyonakri Alkyonpigi Ammochori Ammofaros Ammokolpos
      Anemokastro Anemopyrgos Anemorema Argyrofaros Argyrolimani Argyropigi Astrofaros Astrokastro Astroormos Avgifaros
      Avgilimani Avgipigi Chrysoakri Chrysofaros Chrysoormos Dafnoakri Dafnolimani Dafnopigi Elatokastro Elatorema
      Galazoakri Galazofaros Galazokolpos Kedrokastro Kedrolimani Kedrorema Koryfokastro Kymofaros Kymolimani Kymopyrgos
      Kyparipigi Lithoakri Lithofaros Lithoormos Marmaroakri Marmaropigi Myrtokastro Myrtolimani Myrtoormos Nefelokastro
      Nefelopyrgos Pefkofaros Pefkoormos Sideroakri Zephyroakri
    `),
    clubPatterns: [
      'PAS {town}',
      'AO {town}',
      'AS {town}',
      'GS {town}',
      'AE {town}',
      'APO {town}',
      'Asteras {town}',
      'Doxa {town}',
      'Aetos {town}',
      'Thyella {town}',
    ],
  },

  dutch: {
    first: words(`
      Aaron Adriaan Alain Albert Alec Alex Alexander Alexis Andreas Anton
      Arne Arno Arthur August Axel Baptiste Bart Bas Bastiaan Ben
      Benjamin Benoit Bernd Bert Bjorn Bob Bram Brecht Brent Bruno
      Casper Cedric Charles Chris Christiaan Christian Christophe Clement Colin Corentin
      Cornelis Daan Damien Daniel Davy Dennis Dieter Dimitri Dirk Dorian
      Dries Dylan Eddy Edouard Edwin Elias Emiel Emile Eric Erik
      Erwin Ewout Fabian Fabien Felix Ferre Filip Finn Flor Florent
      Florian Floris Francis Frank Frans Frederic Frederik Gabriel Geert Gert
      Giel Gilles Gino Glenn Gustaaf Guy Hannes Hans Hendrik Henri
      Herman Hugo Ilias Ivo Jack Jacob Jacques Jan Jari Jarne
      Jarno Jasper Jef Jelle Jens Jente Jeroen Jerome Jesse Jitse
      Joachim Jochem Joeri Johan Johannes Jonas Jonathan Joran Jordy Joren
      Joris Jorne Jos Jozef Jules Julien Jurgen Karel Kasper Kenneth
      Kenny Kevin Kobe Koen Koenraad Kris Kristof Kurt Lander Lars
      Laurens Laurent Leander Lenn Lennert Leo Leon Liam Lieven Linus
      Loic Lowie Luc Luca Lucas Ludo Ludovic Lukas Maarten Manu
      Marc Marcel Marco Marius Mark Marnix Marten Martin Mathias Mathieu
      Mathis Mats Matteo Matthias Maurice Max Maxim Maxime Michael Michiel
      Miel Milan Milo Nathan Nick Nico Nicolas Niels Noah Nolan
      Olivier Oscar Otto Pascal Patrick Paul Peter Philip Philippe Pieter
      Quentin Quinten Raf Ralf Remco Remi Renaud Rene Rik Robbe
      Robert Robin Roel Roger Roland Romain Roman Ruben Rudi Ruud
      Sam Sander Sebastiaan Sebastien Sem Senne Seppe Siebe Siem Simon
      Soren Stan Stef Stefaan Stefan Steffen Steven Stijn Sven Tanguy
      Theo Thibault Thibaut Thibo Thijs Thomas Tibo Tijl Tim Timo
      Timon Toby Tom Toon Tristan Tuur Victor Viktor Vince Vincent
      Ward Warre Werner Wesley Wietse Willem Willy Wim Wout Wouter
      Xavier Yannick Yarne Yarno Yente Yoran Yoren Yves Zander Zeno
    `),
    last: words(`
      Acker Ackermans Adriaens Adriaenssens Aerts Albers Alberts Allaert Andries Anthonis
      Arnou Baele Baelen Baert Baeten Baetens Bakker Ballemans Bamps Bastiaens
      Bauwens Bekaert Beke Bekkers Bens Berckmans Berghmans Bergmans Bervoets Beullens
      Bielen Biesemans Bijnens Billen Bogaert Bogaerts Bollens Boon Boonen Borgers
      Borremans Bos Bosch Bosman Bosmans Bosteels Boudry Boulanger Bracke Braekman
      Braem Braet Brands Brants Briers Broeckx Broekmans Broos Brouwer Brouwers
      Bruggeman Bruyninckx Bruyns Buelens Buys Buyse Buysse Caelen Caers Callaert
      Callens Caluwaerts Cammaert Cardoen Carlier Carmans Carpentier Casier Casteels Castelein
      Celis Ceulemans Ceuppens Christiaens Claes Claesen Claessens Claeys Clemens Clement
      Cnudde Cobbaut Coene Coenen Cools Cooreman Coppens Coremans Cornelis Cornelissen
      Corthals Coucke Criel Croes Cuvelier Cuypers Daelemans Daelman Daems Damman
      Daniels Deboeck Deboer Debruyn Deckers Declerck Declercq Decock Decoster Decraene
      Degraaf Degraeve Degroot Degroote Dehaan Dehaene Dejong Dejonge Dekeyser Dekker
      Dekkers Delaet Delanghe Delbeke Delcroix Delporte Demaeyer Deman Demeester Demets
      Demeyer Demulder Depauw Depeuter Depoorter Depraetere Deprez Deridder Deroo Deruyter
      Deschamps Deschepper Deschrijver Desmedt Desmet Devos Devries Dewaele Dewilde Dewit
      Dewitte Dewolf Dhaene Dhondt Didden Dierckx Dierick Dierickx Dirks Dirkx
      Dockx Doms Dries Driesen Driessen Dumont Dupont Eelen Eggermont Engelen
      Engels Everaert Evers Eyckmans Feys Fierens Flament Fonteyn Foulon Franck
      Francken Fransen Franssen Frederix Geens Geeraert Geeraerts Geerts Geldof Geraerts
      Geukens Gevaert Geysen Gielen Gielis Gilis Gillis Goderis Goeman Goemans
      Goethals Goossens Goris Govaert Govaerts Gysbrechts Gysels Haeck Haegeman Haelterman
      Haesen Hannes Hanssens Harmsen Hellemans Helsen Hendrickx Hendriks Hendrikx Heremans
      Hermans Herregods Hertogs Heylen Heyman Heymans Heyndrickx Hofman Hofmans Holsters
      Horemans Hoste Huybrechts Huygens Huys Huysmans Jacobs Jansen Janssen Janssens
      Jaspers Jeurissen Joos Joosen Joosten Joris Jorissen Keersmaekers Kempen Kempeneers
      Kemps Kennis Kerckhofs Kerkhofs Kestens Keuppens Keymeulen Knaepen Kusters Lacroix
      Laenen Laermans Lagae Lambrechts Lamote Lampaert Lanckmans Langers Lannoo Laureys
      Lauwers Lecluyse Leemans Leenaerts Lefevre Lemaire Lemmens Lenaerts Lens Leroy
      Leys Leysen Lievens Lijnen Lodewijks Loos Luyckx Luypaert Luyten Maertens
      Maes Maesen Mahieu Malfait Mannaert Mannaerts Marien Martens Massart Matheus
      Matthys Meeus Meeusen Meijer Melis Mertens Meuleman Meulemans Meuris Meyers
      Michiels Michielsen Moens Moerman Mol Mols Mommen Moonen Moons Moors
      Moreels Mortelmans Mortier Mulder Mulders Muylaert Naessens Nauwelaers Neefs Neelen
      Nelis Nelissen Neven Neyens Neys Nijs Nijssen Nuyens Nuyts Nys
      Ooms Opdebeeck Opsomer Otten Paepe Paepen Pardon Pauwels Peelman Peeraer
      Peeters Pensaert Persoons Peters Philips Pieters Pintens Piron Platteau Poelmans
      Poels Polfliet Pollet Poppe Praet Proost Putman Pype Quintens Raes
      Ramaekers Raskin Regniers Reijnders Remans Remy Renard Renders Renier Reniers
      Reynaert Reynders Reyniers Rijckaert Rijkers Robberechts Robyns Roefs Roelandt Roelandts
      Roelants Roelen Roels Rombaut Rombauts Rombouts Ronsmans Roosen Rosseel Rousseau
      Rutten Ruys Ruysschaert Saelens Saenen Sanders Sannen Scheerlinck Scheers Schelkens
      Schellens Schepens Schepers Schillemans Schoeters Schollaert Schols Schoofs Schoonjans Schoutens
      Schreurs Schrijvers Schuermans Segers Sels Serneels Servais Sevens Severijns Seynaeve
      Simons Sioen Slaets Slegers Smeets Smet Smets Smeulders Smits Smolders
      Snauwaert Snel Sneyers Snoeck Snoeckx Soenen Soete Soetens Somers Soors
      Spruyt Staelens Staes Standaert Stas Steegmans Steeman Steen Steenackers Steens
      Sterckx Steurs Stevens Steyaert Stijnen Stockmans Stoffelen Stouten Stragier Strobbe
      Stroobant Stroobants Strubbe Struyf Stuyck Swerts Swinnen Symons Tack Taelman
      Taeymans Tanghe Tavernier Teirlinck Temmerman Teugels Teunissen Theunis Theunissen Theys
      Thienpont Thierens Thijs Thijssen Thomas Thys Thyssen Tielens Tilleman Timmerman
      Timmermans Toelen Tondeur Torfs Toussaint Tromp Truyen Truyens Tuerlinckx Tuytens
      Tytgat Uytterhoeven Valcke Valckx Vanacker Vanbellingen Vanbergen Vanbrabant Vancamp Vandecasteele
      Vandekerckhove Vandenabeele Vandenberghe Vandenbosch Vandenbroeck Vandendriessche Vandenhende Vandeputte Vanderbeke Vanderheyden
      Vanderlinden Vandermeulen Vanderstappen Vandervelde Vandevelde Vandevoorde Vandewalle Vandeweghe Vandyck Vangheluwe
      Vanhaeren Vanhee Vanherck Vanhoof Vanhoutte Vanhove Vankeer Vanlaer Vanleeuwen Vanlooy
      Vanmechelen Vanmele Vanneste Vanoost Vanoverbeke Vanparys Vanpelt Vanpraet Vanraes Vanrompay
      Vanrooy Vanroy Vansina Vansteen Vansteenkiste Vanthienen Vantieghem Vanvelthoven Verachtert Verbeeck
      Verbeek Verbeke Verbiest Verbist Verboven Verbraeken Verbruggen Vercammen Vercauteren Vercruysse
      Verdonck Vereecke Vereecken Verelst Verfaillie Vergote Verhaegen Verhaeghe Verhaert Verhagen
      Verhasselt Verhelst Verheyden Verheyen Verhoeven Verhulst Verjans Verkammen Verlinden Verlooy
      Vermeer Vermeeren Vermeersch Vermeiren Vermeulen Vermeylen Vermote Verniers Verplancke Verpoort
      Verschaeve Verschelden Verscheure Verschueren Verschuren Versluys Verspeelt Verstraete Verstraeten Verstrepen
      Vervliet Vervoort Verwaest Verwimp Vets Viaene Vinck Vincke Vindevogel Vink
      Vissers Vlaeminck Vleminckx Vlerick Vliegen Vogels Volckaert Vos Vrancken Vranckx
      Vranken Vreys Vrijsen Vroman Vuylsteke Waelkens Waes Wagemans Walravens Waterschoot
      Wauters Wellens Wens Weyens Weyers Weyns Weyts Wielandts Wijnants Wijns
      Wille Willemen Willems Willemsen Willockx Wils Windels Windey Winkelmans Winters
      Witters Wolfs Wouters Wuyts Wynants Wyns Yperman Ysebaert Zegers Zwijsen
    `),
    towns: words(`
      Arenddonk Arendsluis Berkenpoort Beukendonk Bremhaven Bremvoorde Disteldonk Distelkamp Eikensluis Elzenpoort
      Elzenwaard Goudkreek Goudsluis Grienddonk Griendvoorde Heidepoort Heidesluis Hertendonk Hertenpoort Iepenbeek
      Iependonk Iepensluis Kalkdonk Kalkhaven Kleipoort Koperbeek Koperdonk Koperhaven Kreekpoort Kreekvoorde
      Lindesluis Maanbeek Maandonk Maanpoort Meersdonk Meershaven Mistbeek Mistdonk Misthaven Nevelbeek
      Neveldonk Nevelpoort Pareldonk Parelhaven Rietpoort Rietsluis Sparrenbeek Sparrendonk Stormdonk Stormhaven
      Valkendonk Valkenpoort Vlasdonk Vlaspoort Zilverpoort
    `),
    clubPatterns: [
      'KV {town}',
      'KSC {town}',
      'KFC {town}',
      'KRC {town}',
      'KVC {town}',
      'Royal {town}',
      'Sporting {town}',
      'Club {town}',
      'Eendracht {town}',
      'Excelsior {town}',
    ],
  },

  american: {
    first: words(`
      Aaron Abel Abraham Adam Adrian Aidan Alan Albert Alec Alejandro
      Alex Alexander Alfonso Alfred Allen Alonso Andre Andres Andrew Angel
      Anthony Antonio Arthur Asher Ashton Austin Avery Barrett Beau Beckett
      Ben Benjamin Bennett Blake Bowen Brad Bradley Brady Brandon Braxton
      Brayden Brendan Brennan Brent Brett Brian Brock Brody Brooks Bruce
      Bryan Bryce Bryson Cade Caden Caleb Calvin Camden Cameron Carl
      Carlos Carson Carter Casey Cash Cesar Chad Chance Chandler Charles
      Charlie Chase Chris Christian Christopher Clark Clay Clayton Clint Cody
      Colby Cole Colin Collin Colton Conner Connor Conrad Cooper Corbin
      Corey Cory Craig Cristian Cruz Curtis Cyrus Dakota Dale Dalton
      Damian Damien Damon Dan Dane Daniel Danny Dante Darius Darnell
      Darren Daryl David Davis Dawson Dean Deandre Declan Dennis Derek
      Derrick Desmond Devin Devon Dexter Diego Dillon Dominic Donald Dorian
      Douglas Drake Drew Duncan Dustin Dwayne Dylan Easton Eddie Edgar
      Eduardo Edward Edwin Eli Elias Elijah Elliot Elliott Ellis Emanuel
      Emerson Emilio Emmanuel Emmett Enrique Eric Erick Erik Ernest Ernesto
      Esteban Ethan Eugene Evan Everett Ezekiel Ezra Fabian Felipe Felix
      Fernando Finley Finn Fletcher Floyd Forrest Francis Francisco Frank Franklin
      Frederick Gabriel Gage Garrett Gary Gavin George Gerald Gerardo Gideon
      Gilbert Glenn Gordon Grady Graham Grant Grayson Gregory Griffin Guillermo
      Gustavo Hank Harlan Harold Harrison Harry Harvey Hayden Heath Hector
      Henry Holden Howard Hudson Hugh Hugo Hunter Ian Ignacio Isaac
      Isaiah Ismael Israel Ivan Jace Jack Jackson Jacob Jaden Jaime
      Jake Jalen Jamal James Jameson Jamie Jared Jason Jasper Javier
      Jaxon Jay Jayce Jayden Jeffrey Jeremiah Jeremy Jermaine Jerome Jerry
      Jesse Jesus Jett Jimmy Joaquin Joe Joel John Johnathan Johnny
      Jonah Jonas Jonathan Jordan Jorge Jose Joseph Joshua Josiah Josue
      Juan Judah Jude Julian Julio Julius Justin Kade Kaden Kai
      Kaleb Kameron Kane Karl Karson Karter Kayden Keaton Keegan Keith
      Kellan Kelvin Kendall Kendrick Kenneth Kenny Kent Kevin Khalil Kieran
      Killian Kingston Knox Kody Kolton Kurt Kyle Kyler Lamar Lance
      Landon Landry Lane Larry Lawrence Lawson Leandro Lee Leland Leo
      Leon Leonard Leonardo Leroy Lester Levi Lewis Liam Lincoln Lloyd
      Logan Lonnie Lorenzo Louis Luca Lucas Lucian Luis Luka Lukas
      Luke Maddox Malachi Malcolm Malik Manuel Marc Marcel Marcelo Marco
      Marcos Marcus Mario Mark Marlon Marshall Martin Marvin Mason Mateo
      Mathew Mathias Matias Matteo Matthew Maurice Mauricio Maverick Max Maximus
      Maxwell Melvin Micah Michael Miguel Milan Miles Miller Milo Mitchell
      Moises Morgan Moses Myles Nash Nasir Nathan Nathaniel Neal Neil
      Nelson Nicholas Nick Nico Nicolas Nikolas Noah Noe Noel Nolan
      Norman Oakley Oliver Omar Orion Orlando Oscar Otis Otto Owen
      Pablo Parker Patrick Paul Paxton Payton Pedro Perry Peter Peyton
      Philip Phillip Pierce Porter Preston Quentin Quincy Quinn Quinton Rafael
      Ralph Ramiro Ramon Randall Randy Raphael Rashad Raul Ray Raymond
      Reece Reed Reese Reginald Reid Remy Rene Reuben Rex Rhett
      Rhys Ricardo Richard Ricky Riley River Robert Roberto Robin Rocco
      Roderick Rodney Rodolfo Rodrigo Rogelio Roger Roland Rolando Roman Romeo
      Ronald Ronan Ronnie Rory Ross Rowan Roy Ruben Rudy Russell
      Ryan Ryder Ryker Rylan Sage Salvador Sam Samir Samson Samuel
      Santiago Saul Sawyer Scott Sean Sebastian Sergio Seth Shane Shaun
      Shawn Sheldon Shiloh Silas Simon Skyler Solomon Sonny Soren Spencer
      Stanley Stefan Stephen Sterling Steve Steven Sullivan Sutton Tanner Tate
      Taylor Terrance Terrell Terrence Terry Thaddeus Theo Theodore Thiago Thomas
      Timothy Titus Tobias Toby Todd Tomas Tommy Tony Trace Travis
      Trent Trenton Trevor Trey Tristan Troy Tucker Turner Tyler Tyson
      Ulises Uriel Valentin Vance Vaughn Vernon Vicente Victor Vince Vincent
      Wade Walker Wallace Walter Warren Waylon Wayne Wesley Weston Wilder
      William Willie Wilson Winston Wyatt Xander Xavier Zachary Zander Zane
    `),
    last: words(`
      Acosta Adams Aguilar Alexander Allen Alvarado Alvarez Anderson Andrews Armstrong
      Arnold Austin Avila Ayala Bailey Baker Banks Barber Barker Barnes
      Barnett Barrett Barton Bates Bauer Bautista Beck Becker Bell Beltran
      Benitez Bennett Benson Bentley Berger Berry Bishop Black Blair Blake
      Boone Bowen Bowers Bowman Boyd Boyer Bradley Brady Brennan Brewer
      Bridges Briggs Brooks Brown Bruce Bryan Bryant Buchanan Buckley Burgess
      Burke Burnett Burns Burton Butler Byrd Cabrera Calderon Caldwell Calhoun
      Callahan Camacho Cameron Campbell Campos Cannon Cantu Cardenas Carey Carlson
      Carpenter Carr Carrillo Carroll Carson Carter Casey Castaneda Castillo Castro
      Cervantes Chambers Chan Chandler Chang Chapman Chase Chavez Chen Cho
      Choi Christensen Chung Cisneros Clark Clarke Clayton Clements Cobb Cochran
      Cohen Cole Coleman Collier Collins Colon Combs Compton Conley Conner
      Conrad Contreras Conway Cook Cooper Copeland Cordova Cortez Cox Craig
      Crawford Cross Cruz Cummings Cunningham Curry Curtis Dalton Daniels Davenport
      Davidson Davila Davis Dawson Dean Decker Delgado Dennis Diaz Dixon
      Dominguez Donaldson Donnelly Dorsey Douglas Doyle Drake Duarte Dudley Duffy
      Duncan Dunn Duran Durham Dyer Eaton Edwards Elliott Ellis English
      Erickson Escobar Esparza Espinoza Estrada Evans Everett Ewing Farley Farmer
      Farrell Faulkner Ferguson Fernandez Fields Figueroa Finley Fischer Fisher Fitzgerald
      Fleming Fletcher Flores Flowers Floyd Flynn Foley Ford Foster Fowler
      Fox Francis Franco Franklin Frazier Freeman French Friedman Frost Fuentes
      Fuller Gaines Gallagher Gallegos Galloway Galvan Garcia Gardner Garner Garrett
      Garrison Garza Gates Gentry George Gibbs Gibson Gilbert Gill Gillespie
      Gilmore Glenn Glover Golden Gomez Gonzales Gonzalez Goodman Goodwin Gordon
      Gould Graham Grant Graves Gray Green Greene Greer Gregory Griffin
      Griffith Grimes Gross Guerra Guerrero Gutierrez Guzman Hahn Hale Hall
      Hamilton Hammond Hampton Hancock Hansen Hanson Hardin Harding Hardy Harmon
      Harper Harrell Harrington Harris Harrison Hart Hartman Harvey Hawkins Hayden
      Hayes Haynes Heath Henderson Hendricks Hendrix Henry Hensley Herman Hernandez
      Herrera Hess Hewitt Hicks Higgins Hill Hines Hinton Hobbs Hodge
      Hodges Hoffman Hogan Holden Holland Holloway Holmes Holt Hood Hooper
      Hopkins Horn Horton Howard Howell Huang Hubbard Huber Hudson Huerta
      Huffman Hughes Hull Humphrey Hunt Hunter Hurley Hurst Hutchinson Huynh
      Ibarra Ingram Irwin Jackson Jacobs Jacobson James Jarvis Jefferson Jenkins
      Jennings Jensen Jimenez Johnson Johnston Jones Jordan Joseph Juarez Kaminski
      Kane Kang Katz Kaufman Keith Keller Kelley Kelly Kemp Kennedy
      Kent Kerr Kim King Kinney Kirby Kirk Klein Kline Knapp
      Knight Knowles Knox Koch Kowalski Kramer Krause Krueger Kwon Lambert
      Lancaster Landry Lane Lang Lara Larsen Larson Lawrence Lawson Leach
      Leal Leblanc Lee Leon Leonard Lester Levine Levy Lewis Li
      Lim Lin Lindsey Little Liu Livingston Lloyd Logan Long Lopez
      Love Lowe Lozano Lucas Lucero Luna Lutz Lynch Lyons Macias
      Mack Madden Maddox Maguire Mahoney Maldonado Malone Mann Manning Marquez
      Marsh Marshall Martin Martinez Mason Massey Mata Mathews Mathis Matthews
      Maxwell May Mayer Maynard Mayo McBride McCall McCann McCarthy McClain
      McClure McConnell McCormick McCoy McDaniel McDonald McDowell McFarland McGee McGrath
      McGuire McIntosh McIntyre McKay McKee McKenzie McKinney McKnight McLaughlin McLean
      McLeod McMahon McMillan McNeil Meadows Medina Mejia Melendez Melton Mendez
      Mendoza Mercado Mercer Merrill Merritt Meyer Meyers Meza Middleton Miles
      Miller Mills Miranda Mitchell Molina Monroe Montes Montgomery Montoya Moody
      Moon Mooney Moore Mora Morales Moran Moreno Morgan Morris Morrison
      Morrow Morse Morton Moses Mosley Moss Moyer Mueller Mullen Mullins
      Munoz Murillo Murphy Murray Myers Nash Navarro Neal Nelson Newman
      Newton Ngo Nguyen Nichols Nicholson Nielsen Noble Nolan Norman Norris
      Norton Novak Nunez Ochoa Odom Olsen Olson Orozco Orr Ortega
      Ortiz Osborne Owen Owens Pace Pacheco Padilla Page Palmer Park
      Parker Parks Parrish Parsons Patel Patrick Patterson Patton Paul Payne
      Pearson Peck Pena Pennington Peralta Perez Perkins Perry Peters Petersen
      Peterson Pham Phelps Phillips Pierce Pineda Pittman Pollard Ponce Poole
      Pope Porter Potter Powell Powers Pratt Preston Price Prince Pruitt
      Pugh Quinn Ramirez Ramos Ramsey Randall Randolph Rangel Rasmussen Ray
      Raymond Reed Reese Reeves Reid Reilly Reyes Reynolds Rhodes Rice
      Richards Richardson Richmond Riggs Riley Rios Ritter Rivas Rivera Rivers
      Roach Robbins Roberson Roberts Robertson Robinson Robles Rocha Rodgers Rodriguez
      Rogers Rojas Rollins Roman Romero Rosales Rosario Rose Rosenberg Ross
      Roth Rowe Rowland Roy Rubio Ruiz Rush Russell Russo Rutledge
      Ryan Salas Salazar Salinas Sampson Sanchez Sanders Sandoval Sanford Santana
      Santiago Santos Saunders Savage Sawyer Schaefer Schmidt Schmitt Schneider Schroeder
      Schultz Schwartz Scott Sellers Serrano Sexton Shaffer Shah Shannon Sharp
      Shaw Shea Shelton Shepard Shepherd Sherman Shields Short Silva Simmons
      Simon Simpson Sims Singh Singleton Skinner Sloan Small Smith Snow
      Snyder Solis Solomon Sosa Soto Sparks Spears Spencer Stafford Stanley
      Stanton Stark Steele Stein Stephens Stephenson Stern Stevens Stevenson Stewart
      Stokes Stone Stout Strickland Strong Stuart Suarez Sullivan Summers Sutton
      Swanson Sweeney Sykes Tanner Tapia Tate Taylor Terrell Terry Thomas
      Thompson Thornton Todd Torres Townsend Tran Travis Trejo Trevino Trujillo
      Truong Tucker Turner Tyler Underwood Valdez Valencia Valentine Valenzuela Vance
      Vang Vargas Vasquez Vaughan Vaughn Vazquez Vega Velasquez Velazquez Velez
      Villa Villalobos Villanueva Villarreal Villegas Vincent Vo Vogel Vu Wade
      Wagner Walker Wall Wallace Waller Walsh Walter Walters Walton Wang
      Ward Ware Warner Warren Washington Waters Watkins Watson Watts Weaver
      Webb Weber Webster Weeks Weiss Welch Wells West Wheeler Whitaker
      White Whitehead Whitney Wiggins Wilcox Wilder Wiley Wilkerson Wilkins Wilkinson
      Williams Williamson Willis Wilson Winters Wise Wolf Wolfe Wong Wood
      Woods Woodward Wright Wu Wyatt Yang Yates Yoder York Young
      Yu Zamora Zavala Zhang Zimmerman Zuniga
    `),
    towns: words(`
      Alderbluff Aldergulch Aspengulch Aspenledge Bisonbluff Bisonreach Cinderbluff Cinderledge Cobaltcreek Cobaltmesa
      Condorbluff Condorpeak Coppergulch Copperledge Coyotebluff Coyotereach Driftbluff Driftshoal Duskcanyon Duskhollow
      Emberbluff Embermesa Flintgulch Flintshoal Granitegulch Graniteshoal Hawkledge Hawkshoal Ironshoal Juniperbluff
      Junipergulch Kestrelbluff Kestrelmesa Larkgulch Larkshoal Ochrebluff Ochremesa Ospreybluff Ospreyshoal Pinyonbluff
      Pinyonmesa Quartzbluff Quartzreach Sagegulch Sageshoal Shalebluff Shalegulch Slatebluff Slateshoal Sorrelbluff
      Sumacbluff Tamarackcreek Vesperbluff Yarrowbluff Yuccamesa
    `),
    clubPatterns: [
      '{town} FC',
      '{town} SC',
      '{town} United',
      '{town} City',
      'Real {town}',
      'Sporting {town}',
      'Inter {town}',
      '{town} Athletic',
      '{town} Republic',
      '{town} Union',
    ],
  },
};

/** Style-specific fallback town stems and qualifiers once curated town lists are exhausted. */
export const MORE_TOWN_FALLBACKS: Record<MoreNameStyle, TownFallback> = {
  italian: {
    prefixes: words(`
      Alba Ambra Azzurro Brezza Brina Castel Cedro Colle
      Corallo Falco Faro Giglio Lauro Mirto Nebbia Salice
    `),
    suffixes: words('brezza brina colle corallo costa lago lido marmo mira porto riva valle'),
    qualifiers: words('Nuova Alta Bassa Nord Sud Grande Piccola Val'),
  },
  arabic: {
    prefixes: words(`
      Ayn Badr Bahr Dar Dhahab Fajr Ghadir Hisn
      Jabal Lulu Marjan Najm Nakhl Nasim Qamar Saqr
    `),
    suffixes: words('bahr barq fajr ghadir hisn marjan mina najm noor qasr raml wadi'),
    qualifiers: words('Jadid Shamal Janub Sharq Gharb Ulya Sufla Kabir'),
  },
  greek: {
    prefixes: words(`
      Aeto Akti Alkyon Ammo Anemo Argyro Astro Avgi
      Chryso Dafno Elato Galazo Kedro Kymo Litho Myrto
    `),
    suffixes: words('akri chori faros kambo kastro kolpos limani ormos petra pigi pyrgos rema'),
    qualifiers: words('Nea Palaia Ano Kato Voreia Notia Megali Mikri'),
  },
  dutch: {
    prefixes: words(`
      Arend Berken Beuken Brem Distel Eiken Elzen Goud
      Griend Herten Iepen Koper Maan Nevel Parel Valken
    `),
    suffixes: words('beek donk duin haven heide kamp kreek meer poort sluis voorde waard'),
    qualifiers: words('Nieuw Oud Noord Zuid Oost West Groot Klein'),
  },
  american: {
    prefixes: words(`
      Alder Aspen Bison Cinder Cobalt Condor Copper Coyote
      Ember Juniper Kestrel Ochre Osprey Pinyon Quartz Tamarack
    `),
    suffixes: words('bluff canyon creek crest gulch hollow ledge mesa peak reach ridge shoal'),
    qualifiers: words('New North South East West Fort Port Mount'),
  },
};

/** Procedural stadium naming templates using '{city}'. */
export const MORE_STADIUM_PATTERNS: Record<MoreNameStyle, readonly string[]> = {
  italian: ['Stadio {city}', 'Parco {city}', '{city} Arena', 'Stadio Comunale di {city}'],
  arabic: ['Malab {city}', 'Istad {city}', '{city} Arena', '{city} Stadium'],
  greek: ['Stadio {city}', 'Gipedo {city}', '{city} Arena', 'Dimotiko Stadio {city}'],
  dutch: ['{city} Stadion', '{city} Arena', '{city} Park', 'Sportpark {city}'],
  american: ['{city} Park', '{city} Field', '{city} Stadium', '{city} Arena'],
};

/** Invented top and second tier league names in each style's language, using '{n}' for the nation. */
export const MORE_LEAGUE_NAMES: Record<MoreNameStyle, readonly [string, string]> = {
  italian: ['Lega Corona di {n}', 'Lega Faro di {n}'],
  arabic: ['Dawri Taj {n}', 'Dawri Manar {n}'],
  greek: ['Protathlima Koronas {n}', 'Protathlima Farou {n}'],
  dutch: ['{n} Kroonliga', '{n} Bakenliga'],
  american: ['{n} Banner League', '{n} Compass League'],
};

/** Invented domestic cup names using '{n}' for the nation. */
export const MORE_CUP_NAMES: Record<MoreNameStyle, string> = {
  italian: 'Coppa di {n}',
  arabic: 'Kas {n}',
  greek: 'Kypello {n}',
  dutch: 'Beker van {n}',
  american: '{n} Crest Cup',
};
