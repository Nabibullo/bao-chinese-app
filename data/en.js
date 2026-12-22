const L = (tg, ru) => ({ tg, ru });
const P = (left, tg, ru, sub) => ({ left, right: { tg, ru }, leftSub: sub });

const choice = (p, q, options, answer, explain, sub) => ({ type: 'choice', prompt: p, question: q, options, answer, explain, questionSub: sub });
const listen = (audio, options, answer, explain, roman) => ({ type: 'listen', audio, options, answer, explain, roman });
const translate = (tg, ru, tokens, answer, explain, roman, join) => ({ type: 'translate', source: { tg, ru }, tokens, answer, explain, roman, join });
const write = (p, q, accepted, explain, roman) => ({ type: 'type', prompt: p, question: q, accepted, explain, roman });
const match = (pairs, explain) => ({ type: 'match', pairs, explain });

export const EN = {
  id: 'en',
  badge: 'EN',
  tone: 'teal',
  speech: 'en-US',
  sourceMode: 'ui',
  name: { tg: 'Англисӣ', ru: 'Английский' },
  targetLabel: { tg: 'Англисӣ', ru: 'Английский' },
  hero: {
    tg: {
      title: 'Англисӣ осонтар аз он аст, ки фикр мекунед.',
      text: 'Калима ба калима, дарс ба дарс. 5 дақиқа дар як рӯз — ва шумо аллакай ҳарф мезанед.',
    },
    ru: {
      title: 'Английский проще, чем кажется.',
      text: 'Слово за словом, урок за уроком. 5 минут в день — и вы уже говорите.',
    },
  },
  greetings: ['Hello!', 'Let’s go!'],
  units: [
    {
      id: 'en-u1',
      style: 'clay',
      title: L('Мулоқот ва шиносоӣ', 'Знакомство и приветствия'),
      description: L('Аввалин калимаҳо: салом, шиносоӣ ва хонавода.', 'Первые слова: приветствия, знакомство и семья.'),
      lessons: [
        {
          id: 'en-1-1',
          icon: 'chat',
          title: L('Салом ва хайр', 'Привет и пока'),
          exercises: [
            choice(
              L('Калимаи «Hello» чи маъно дорад?', 'Что значит «Hello»?'),
              'Hello',
              [L('Салом', 'Привет'), L('Хайр', 'Пока'), L('Ташаккур', 'Спасибо'), L('Лутфан', 'Пожалуйста')],
              0,
              L('«Hello» — «Салом». Ин калимаи маъмултарини шиносоӣ аст.', '«Hello» — «Привет». Это самое популярное слово для знакомства.'),
            ),
            listen(
              'Good morning.',
              ['Good morning.', 'Good night.', 'Goodbye.', 'See you later.'],
              0,
              L('«Good morning» — «Субҳ ба хайр».', '«Good morning» — «Доброе утро».'),
            ),
            translate(
              'Ман Аҳмад ҳастам.', 'Я Ахмад.',
              ['I', 'am', 'Ahmad', 'is', 'you'], ['I', 'am', 'Ahmad'],
              L('Тартиби калимаҳо: I am Ahmad. Феъли «am» бо «I» меояд.', 'Порядок слов: I am Ahmad. Глагол «am» используется с «I».'),
            ),
            match(
              [P('Hello', 'Салом', 'Привет'), P('Thank you', 'Ташаккур', 'Спасибо'), P('Goodbye', 'Хайр', 'Пока'), P('Please', 'Лутфан', 'Пожалуйста')],
              L('Ҳар калима маънои худро дорад: Hello — салом, Thank you — ташаккур.', 'У каждого слова своё значение: Hello — привет, Thank you — спасибо.'),
            ),
            write(
              L('«То боздид»-ро ба англисӣ чӣ гуна нависем?', 'Как написать «До свидания» по-английски?'),
              L('То боздид', 'До свидания'),
              ['Goodbye', 'Bye', 'Good bye', 'See you', 'Goodbye.'],
              L('«Goodbye» ё «Bye» — ҳарду дурустанд.', '«Goodbye» и «Bye» — оба варианта верны.'),
            ),
          ],
        },
        {
          id: 'en-1-2',
          icon: 'users',
          title: L('Ман ва ту', 'Я и ты'),
          exercises: [
            choice(
              L('Калимаи «She» чи маъно дорад?', 'Что значит «She»?'),
              'She',
              [L('Вай (зан)', 'Она'), L('Вай (мард)', 'Он'), L('Мо', 'Мы'), L('Онҳо', 'Они')],
              0,
              L('«She» ба зани дуюм шахс ишора мекунад: она.', '«She» указывает на женщину: она.'),
            ),
            listen(
              'She is my sister.',
              ['She is my sister.', 'He is my brother.', 'She is my mother.', 'He is my father.'],
              0,
              L('«She is my sister» — «Вай хоҳари ман аст».', '«She is my sister» — «Она моя сестра».'),
            ),
            translate(
              'Мо донишҷӯ ҳастем.', 'Мы студенты.',
              ['We', 'are', 'students', 'They', 'is', 'student'], ['We', 'are', 'students'],
              L('Бо «we» феъли «are» меояд: We are students.', 'С «we» используется глагол «are»: We are students.'),
            ),
            match(
              [P('I', 'Ман', 'Я'), P('You', 'Ту', 'Ты'), P('He', 'Вай (мард)', 'Он'), P('We', 'Мо', 'Мы')],
              L('I — ман, You — ту, He — вай (мард), We — мо.', 'I — я, You — ты, He — он, We — мы.'),
            ),
            write(
              L('«Вай бародари ман аст»-ро ба англисӣ нависед.', 'Напишите «Он мой брат» по-английски.'),
              L('Вай бародари ман аст.', 'Он мой брат.'),
              ['He is my brother.', 'He is my brother', "He's my brother", "He's my brother."],
              L('«He is» ё «He’s» — ҳарду дурустанд.', '«He is» или «He’s» — оба варианта верны.'),
            ),
          ],
        },
        {
          id: 'en-1-3',
          icon: 'home',
          title: L('Хонавода', 'Семья'),
          exercises: [
            choice(
              L('Калимаи «mother» чи маъно дорад?', 'Что значит «mother»?'),
              'mother',
              [L('Модар', 'Мама'), L('Падар', 'Папа'), L('Хоҳар', 'Сестра'), L('Бародар', 'Брат')],
              0,
              L('«Mother» — модар, «father» — падар.', '«Mother» — мама, «father» — папа.'),
            ),
            listen(
              'This is my family.',
              ['This is my family.', 'This is my father.', 'This is my house.', 'My family is big.'],
              0,
              L('«This is my family» — «Ин хонаводаи ман аст».', '«This is my family» — «Это моя семья».'),
            ),
            translate(
              'Ин хонаводаи ман аст.', 'Это моя семья.',
              ['This', 'is', 'my', 'family', 'are', 'your', 'house'], ['This', 'is', 'my', 'family'],
              L('«This is» — «Ин аст». «Family» — хонавода.', '«This is» — «Это». «Family» — семья.'),
            ),
            match(
              [P('Mother', 'Модар', 'Мама'), P('Father', 'Падар', 'Папа'), P('Sister', 'Хоҳар', 'Сестра'), P('Brother', 'Бародар', 'Брат')],
              L('Аъзои хонавода: mother, father, sister, brother.', 'Члены семьи: mother, father, sister, brother.'),
            ),
            write(
              L('«Ин падари ман аст»-ро ба англисӣ нависед.', 'Напишите «Это мой отец» по-английски.'),
              L('Ин падари ман аст.', 'Это мой отец.'),
              ['This is my father.', 'This is my father', 'This is my dad.', 'This is my dad'],
              L('«Father» — шакли расмӣ, «dad» — худодод.', '«Father» — официально, «dad» — по-дружески.'),
            ),
          ],
        },
        {
          id: 'en-1-4',
          icon: 'palette',
          title: L('Рангҳо ва ашё', 'Цвета и предметы'),
          exercises: [
            choice(
              L('Калимаи «red» чи маъно дорад?', 'Что значит «red»?'),
              'red',
              [L('Сурх', 'Красный'), L('Сабз', 'Зелёный'), L('Кабуд', 'Синий'), L('Зард', 'Жёлтый')],
              0,
              L('«Red» — сурх. Мисол: a red apple — себи сурх.', '«Red» — красный. Пример: a red apple — красное яблоко.'),
            ),
            listen(
              'The sky is blue.',
              ['The sky is blue.', 'The sky is green.', 'The book is blue.', 'The cat is black.'],
              0,
              L('«The sky is blue» — «Осмон кабуд аст».', '«The sky is blue» — «Небо голубое».'),
            ),
            translate(
              'Ин китоб сабз аст.', 'Эта книга зелёная.',
              ['This', 'book', 'is', 'green', 'apple', 'red', 'are'], ['This', 'book', 'is', 'green'],
              L('«Book» — китоб, «green» — сабз.', '«Book» — книга, «green» — зелёный.'),
            ),
            match(
              [P('red', 'Сурх', 'Красный'), P('green', 'Сабз', 'Зелёный'), P('blue', 'Кабуд', 'Синий'), P('yellow', 'Зард', 'Жёлтый')],
              L('Рангҳоро аз ёд гиред: red, green, blue, yellow.', 'Запомните цвета: red, green, blue, yellow.'),
            ),
            write(
              L('«Ин себ сурх аст»-ро ба англисӣ нависед.', 'Напишите «Это яблоко красное» по-английски.'),
              L('Ин себ сурх аст.', 'Это яблоко красное.'),
              ['This apple is red.', 'This apple is red', 'The apple is red.', 'The apple is red'],
              L('«This apple is red» — пурратарин тарҷума.', '«This apple is red» — самый точный перевод.'),
            ),
          ],
        },
      ],
    },
    {
      id: 'en-u2',
      style: 'teal',
      title: L('Ҳар рӯз', 'Каждый день'),
      description: L('Хӯрок, вақт ва шаҳр — забоне, ки ҳар рӯз лозим аст.', 'Еда, время и город — язык, который нужен каждый день.'),
      lessons: [
        {
          id: 'en-2-1',
          icon: 'bowl',
          title: L('Хӯрок ва нӯшокӣ', 'Еда и напитки'),
          exercises: [
            choice(
              L('Калимаи «bread» чи маъно дорад?', 'Что значит «bread»?'),
              'bread',
              [L('Нон', 'Хлеб'), L('Об', 'Вода'), L('Чой', 'Чай'), L('Панир', 'Сыр')],
              0,
              L('«Bread» — нон. «I eat bread» — «Ман нон мехӯрам».', '«Bread» — хлеб. «I eat bread» — «Я ем хлеб».'),
            ),
            listen(
              'I drink tea.',
              ['I drink tea.', 'I drink water.', 'I eat bread.', 'I eat cheese.'],
              0,
              L('«Drink» — нӯшидан, «eat» — хӯрдан. Пас «I drink tea» — «Ман чой менӯшам».', '«Drink» — пить, «eat» — есть. Значит, «I drink tea» — «Я пью чай».'),
            ),
            translate(
              'Ман нон ва панир мехӯрам.', 'Я ем хлеб и сыр.',
              ['I', 'eat', 'bread', 'and', 'cheese', 'drink', 'tea', 'or'], ['I', 'eat', 'bread', 'and', 'cheese'],
              L('«And» — «ва», «or» — «ё». Дар ин ҷо ду маҳсулот ҳастанд: bread and cheese.', '«And» — «и», «or» — «или». Здесь два продукта: bread and cheese.'),
            ),
            match(
              [P('water', 'Об', 'Вода'), P('bread', 'Нон', 'Хлеб'), P('tea', 'Чой', 'Чай'), P('apple', 'Себ', 'Яблоко')],
              L('Нӯшокӣ ва хӯрок: water, bread, tea, apple.', 'Напитки и еда: water, bread, tea, apple.'),
            ),
            write(
              L('«Вай қаҳва менӯшад»-ро ба англисӣ нависед.', 'Напишите «Она пьёт кофе» по-английски.'),
              L('Вай қаҳва менӯшад.', 'Она пьёт кофе.'),
              ['She drinks coffee.', 'She drinks coffee', 'He drinks coffee.', 'He drinks coffee'],
              L('«Вай» ҳам «у», ҳам «она» мешавад; дар русӣ «она» интихоб шудааст.', '«Вай» может означать и «он», и «она»; в русском варианте выбрано «она».'),
            ),
          ],
        },
        {
          id: 'en-2-2',
          icon: 'clock',
          title: L('Вақт ва рақамҳо', 'Время и числа'),
          exercises: [
            choice(
              L('Калимаи «five» чи маъно дорад?', 'Что значит «five»?'),
              'five',
              [L('Панҷ', 'Пять'), L('Се', 'Три'), L('Ҳафт', 'Семь'), L('Даҳ', 'Десять')],
              0,
              L('«Five» — панҷ: one, two, three, four, five.', '«Five» — пять: one, two, three, four, five.'),
            ),
            listen(
              "It is seven o'clock.",
              ["It is seven o'clock.", "It is six o'clock.", "It is eleven o'clock.", "It is ten o'clock."],
              0,
              L('«Seven» — ҳафт, «o’clock» — соат. Яъне «Соат ҳафт аст».', '«Seven» — семь, «o’clock» — час. То есть «Сейчас семь часов».'),
            ),
            translate(
              'Ман соати нӯҳ кор мекунам.', 'Я работаю в девять часов.',
              ['I', 'work', 'at', 'nine', "o'clock", 'six', 'on', 'is'], ['I', 'work', 'at', 'nine', "o'clock"],
              L('Вақтро бо «at» ифода мекунанд: at nine o’clock.', 'Время выражается с помощью «at»: at nine o’clock.'),
            ),
            match(
              [P('one', 'Як', 'Один'), P('three', 'Се', 'Три'), P('five', 'Панҷ', 'Пять'), P('ten', 'Даҳ', 'Десять')],
              L('Рақамҳо: one, three, five, ten.', 'Числа: one, three, five, ten.'),
            ),
            write(
              L('«Имрӯз душанбе аст»-ро ба англисӣ нависед.', 'Напишите «Сегодня понедельник» по-английски.'),
              L('Имрӯз душанбе аст.', 'Сегодня понедельник.'),
              ['Today is Monday.', 'Today is Monday', 'It is Monday today.', 'It is Monday today'],
              L('Рӯзҳои ҳафта: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday.', 'Дни недели: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday.'),
            ),
          ],
        },
        {
          id: 'en-2-3',
          icon: 'map',
          title: L('Дар шаҳр', 'В городе'),
          exercises: [
            choice(
              L('Калимаи «left» чи маъно дорад?', 'Что значит «left»?'),
              'left',
              [L('Чап', 'Налево'), L('Рост', 'Направо'), L('Наздик', 'Рядом'), L('Дур', 'Далеко')],
              0,
              L('«Left» — чап, «right» — рост. «Turn left» — «Ба чап гардед».', '«Left» — налево, «right» — направо. «Turn left» — «Поверните налево».'),
            ),
            listen(
              'The museum is near the park.',
              ['The museum is near the park.', 'The market is near the bank.', 'The park is near the museum.', 'The museum is on the left.'],
              0,
              L('«Museum» — осорхона, «near» — наздик, «park» — боғ.', '«Museum» — музей, «near» — рядом, «park» — парк.'),
            ),
            translate(
              'Ҳаммом дар тарафи рост аст.', 'Ванная находится справа.',
              ['The', 'bathroom', 'is', 'on', 'the', 'right', 'left', 'in', 'are'], ['The', 'bathroom', 'is', 'on', 'the', 'right'],
              L('«On the right» — «дар тарафи рост», «on the left» — «дар тарафи чап».', '«On the right» — справа, «on the left» — слева.'),
            ),
            match(
              [P('station', 'Вокзал', 'Вокзал'), P('market', 'Бозор', 'Рынок'), P('street', 'Кӯча', 'Улица'), P('pharmacy', 'Дорухона', 'Аптека')],
              L('Ҷойҳои шаҳр: station, market, street, pharmacy.', 'Места в городе: station, market, street, pharmacy.'),
            ),
            write(
              L('«Ман ба бозор меравам»-ро ба англисӣ нависед.', 'Напишите «Я иду на рынок» по-английски.'),
              L('Ман ба бозор меравам.', 'Я иду на рынок.'),
              ['I go to the market.', 'I go to the market', 'I am going to the market.', 'I am going to the market', "I'm going to the market.", "I'm going to the market"],
              L('«Go to the market» — «ба бозор рафтан».', '«Go to the market» — «идти на рынок».'),
            ),
          ],
        },
        {
          id: 'en-2-4',
          icon: 'briefcase',
          title: L('Кор ва рӯзҳо', 'Работа и дни'),
          exercises: [
            choice(
              L('Калимаи «teacher» чи маъно дорад?', 'Что значит «teacher»?'),
              'teacher',
              [L('Муаллим', 'Учитель'), L('Духтур', 'Врач'), L('Муҳандис', 'Инженер'), L('Ронанда', 'Водитель')],
              0,
              L('«Teacher» — муаллим. Калимаи «teach» маънои «таълим додан» дорад.', '«Teacher» — учитель. Слово «teach» означает «учить, преподавать».'),
            ),
            listen(
              'My brother works at a bank.',
              ['My brother works at a bank.', 'My sister works at a school.', 'My brother works at a hospital.', 'My father works at a bank.'],
              0,
              L('«My brother works at a bank» — «Бародари ман дар бонк кор мекунад».', '«My brother works at a bank» — «Мой брат работает в банке».'),
            ),
            translate(
              'Хоҳарам дар беморхона кор мекунад.', 'Моя сестра работает в больнице.',
              ['My', 'sister', 'works', 'at', 'the', 'hospital', 'brother', 'work', 'in'], ['My', 'sister', 'works', 'at', 'the', 'hospital'],
              L('«Works» бо «he/she» — бо «-s» навишта мешавад. «Hospital» — беморхона.', '«Works» с «he/she» пишется с «-s». «Hospital» — больница.'),
            ),
            match(
              [P('teacher', 'Муаллим', 'Учитель'), P('doctor', 'Духтур', 'Врач'), P('engineer', 'Муҳандис', 'Инженер'), P('driver', 'Ронанда', 'Водитель')],
              L('Касбҳо: teacher, doctor, engineer, driver.', 'Профессии: teacher, doctor, engineer, driver.'),
            ),
            write(
              L('«Ман муҳандис ҳастам»-ро ба англисӣ нависед.', 'Напишите «Я инженер» по-английски.'),
              L('Ман муҳандис ҳастам.', 'Я инженер.'),
              ['I am an engineer.', 'I am an engineer', "I'm an engineer.", "I'm an engineer"],
              L('Пеш аз касбҳое, ки бо садоноз оғоз мешаванд, «an» мегузоранд: an engineer.', 'Перед профессиями на гласный звук ставится «an»: an engineer.'),
            ),
          ],
        },
      ],
    },
    {
      id: 'en-u3',
      style: 'gold',
      title: L('Сафар', 'Путешествия'),
      description: L('Дар фурудгоҳ, меҳмонхона ва тарабхона ботиррона ҳарф занед.', 'Уверенно говорите в аэропорту, отеле и ресторане.'),
      lessons: [
        {
          id: 'en-3-1',
          icon: 'plane',
          title: L('Дар фурудгоҳ', 'В аэропорту'),
          exercises: [
            choice(
              L('Калимаи «ticket» чи маъно дорад?', 'Что значит «ticket»?'),
              'ticket',
              [L('Чипта', 'Билет'), L('Шиноснома', 'Паспорт'), L('Бағоҷ', 'Багаж'), L('Рейс', 'Рейс')],
              0,
              L('«Ticket» — чипта. «A ticket to Dushanbe» — «Чипта ба Душанбе».', '«Ticket» — билет. «A ticket to Dushanbe» — «Билет до Душанбе».'),
            ),
            listen(
              'Where is passport control?',
              ['Where is passport control?', 'Where is the airport?', 'Where is my luggage?', 'Where is the hotel?'],
              0,
              L('«Passport control» — назорати шиноснома. «Where is...?» — «... дар куҷост?»', '«Passport control» — паспортный контроль. «Where is...?» — «Где находится...?»'),
            ),
            translate(
              'Ман чиптаи худро гум кардам.', 'Я потерял свой билет.',
              ['I', 'lost', 'my', 'ticket', 'find', 'your', 'passport', 'have'], ['I', 'lost', 'my', 'ticket'],
              L('«Lost» — гум кардам (шакли гузаштаи «lose»).', '«Lost» — потерял (прошедшая форма глагола «lose»).'),
            ),
            match(
              [P('airport', 'Фурудгоҳ', 'Аэропорт'), P('ticket', 'Чипта', 'Билет'), P('luggage', 'Бағоҷ', 'Багаж'), P('passport', 'Шиноснома', 'Паспорт')],
              L('Дар фурудгоҳ: airport, ticket, luggage, passport.', 'В аэропорту: airport, ticket, luggage, passport.'),
            ),
            write(
              L('«Рейс соати даҳ парвоз мекунад»-ро ба англисӣ нависед.', 'Напишите «Рейс вылетает в десять часов» по-английски.'),
              L('Рейс соати даҳ парвоз мекунад.', 'Рейс вылетает в десять часов.'),
              ['The flight departs at ten.', 'The flight departs at ten', 'The flight leaves at ten.', 'The flight leaves at ten', 'The flight departs at 10.', 'The flight leaves at 10.'],
              L('«Flight» — рейс, «departs» ё «leaves» — парвоз мекунад.', '«Flight» — рейс, «departs» или «leaves» — вылетает.'),
            ),
          ],
        },
        {
          id: 'en-3-2',
          icon: 'bed',
          title: L('Дар меҳмонхона', 'В отеле'),
          exercises: [
            choice(
              L('Калимаи «room» чи маъно дорад?', 'Что значит «room»?'),
              'room',
              [L('Ҳуҷра', 'Комната'), L('Калид', 'Ключ'), L('Кат', 'Кровать'), L('Тиреза', 'Окно')],
              0,
              L('«Room» — ҳуҷра. «A room for two nights» — «Ҳуҷра барои ду шаб».', '«Room» — комната. «A room for two nights» — «Комната на две ночи».'),
            ),
            listen(
              'Breakfast is at eight.',
              ['Breakfast is at eight.', 'Breakfast is at seven.', 'Dinner is at eight.', 'The room is at eight.'],
              0,
              L('«Breakfast» — афторӣ. «Breakfast is at eight» — «Афторӣ соати ҳашт аст».', '«Breakfast» — завтрак. «Breakfast is at eight» — «Завтрак в восемь часов».'),
            ),
            translate(
              'Калиди ҳуҷра дар миз аст.', 'Ключ от комнаты на столе.',
              ['The', 'room', 'key', 'is', 'on', 'the', 'table', 'in', 'bed'], ['The', 'room', 'key', 'is', 'on', 'the', 'table'],
              L('«Room key» — калиди ҳуҷра, «on the table» — дар миз.', '«Room key» — ключ от комнаты, «on the table» — на столе.'),
            ),
            match(
              [P('key', 'Калид', 'Ключ'), P('bed', 'Кат', 'Кровать'), P('window', 'Тиреза', 'Окно'), P('table', 'Миз', 'Стол')],
              L('Дар ҳуҷра: key, bed, window, table.', 'В комнате: key, bed, window, table.'),
            ),
            write(
              L('«Ҳуҷра тоза аст»-ро ба англисӣ нависед.', 'Напишите «Комната чистая» по-английски.'),
              L('Ҳуҷра тоза аст.', 'Комната чистая.'),
              ['The room is clean.', 'The room is clean', 'Room is clean.', 'Room is clean'],
              L('«Clean» — тоза. Мисол: The room is clean.', '«Clean» — чистый. Пример: The room is clean.'),
            ),
          ],
        },
        {
          id: 'en-3-3',
          icon: 'utensils',
          title: L('Дар тарабхона', 'В ресторане'),
          exercises: [
            choice(
              L('Калимаи «bill» чи маъно дорад?', 'Что значит «bill»?'),
              'bill',
              [L('Ҳисоб', 'Счёт'), L('Меню', 'Меню'), L('Пешхизмат', 'Официант'), L('Коса', 'Миска')],
              0,
              L('«Bill» — ҳисоб. «Can I have the bill, please?» — «Метавонед ҳисобро оваред?»', '«Bill» — счёт. «Can I have the bill, please?» — «Можно счёт, пожалуйста?»'),
            ),
            listen(
              'Would you like some tea?',
              ['Would you like some tea?', 'Would you like some coffee?', 'Do you like the tea?', 'Can I have the bill, please?'],
              0,
              L('«Would you like...?» — шакли боодоби «Мехоҳед...?».', '«Would you like...?» — вежливая форма «Хотите...?».'),
            ),
            translate(
              'Ман як косаи шӯрбо мехоҳам.', 'Я хочу миску супа.',
              ['I', 'would', 'like', 'a', 'bowl', 'of', 'soup', 'want', 'plate', 'salad'], ['I', 'would', 'like', 'a', 'bowl', 'of', 'soup'],
              L('«I would like» — «мехоҳам» бо тавозуъ. «A bowl of soup» — «як коса шӯрбо».', '«I would like» — вежливое «я хочу». «A bowl of soup» — «миска супа».'),
            ),
            match(
              [P('bill', 'Ҳисоб', 'Счёт'), P('menu', 'Меню', 'Меню'), P('waiter', 'Пешхизмат', 'Официант'), P('table', 'Миз', 'Стол')],
              L('Дар тарабхона: bill, menu, waiter, table.', 'В ресторане: bill, menu, waiter, table.'),
            ),
            write(
              L('«Ин хӯрок хеле бомазза аст»-ро ба англисӣ нависед.', 'Напишите «Это блюдо очень вкусное» по-английски.'),
              L('Ин хӯрок хеле бомазза аст.', 'Это блюдо очень вкусное.'),
              ['This food is very tasty.', 'This food is very tasty', 'This dish is very tasty.', 'This dish is very tasty', 'This food is delicious.', 'This food is delicious'],
              L('«Tasty» ё «delicious» — бомазза, «very» — хеле.', '«Tasty» или «delicious» — вкусный, «very» — очень.'),
            ),
          ],
        },
      ],
    },
  ],
};
