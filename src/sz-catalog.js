/* 安居客深圳租房真实分类数据（位置：全部12区+二级商圈 / 全部20条地铁线+站点、租金、房型、类型、更多筛选） */
((globalScope) => {
  'use strict';

  const RENT_PRESETS = [
    { label: '全部', token: '', minPrice: '', maxPrice: '' },
    { label: '1000元以下', token: 'zj101-tj1', minPrice: '0', maxPrice: '1000' },
    { label: '1000-1500元', token: 'zj102-tj1', minPrice: '1000', maxPrice: '1500' },
    { label: '1500-2000元', token: 'zj103-tj1', minPrice: '1500', maxPrice: '2000' },
    { label: '2000-2500元', token: 'zj104-tj1', minPrice: '2000', maxPrice: '2500' },
    { label: '2500-3000元', token: 'zj105-tj1', minPrice: '2500', maxPrice: '3000' },
    { label: '3000-4000元', token: 'zj106-tj1', minPrice: '3000', maxPrice: '4000' },
    { label: '4000-5000元', token: 'zj107-tj1', minPrice: '4000', maxPrice: '5000' },
    { label: '5000-6000元', token: 'zj108-tj1', minPrice: '5000', maxPrice: '6000' },
    { label: '6000-8000元', token: 'zj109-tj1', minPrice: '6000', maxPrice: '8000' },
    { label: '8000-15000元', token: 'zj110-tj1', minPrice: '8000', maxPrice: '15000' },
    { label: '15000元以上', token: 'zj111-tj1', minPrice: '15000', maxPrice: '' },
  ];

  const ROOM_TYPES = [
    { value: '', label: '全部' },
    { value: 'fx1', label: '一室' },
    { value: 'fx2', label: '二室' },
    { value: 'fx3', label: '三室' },
    { value: 'fx4', label: '四室' },
    { value: 'fx5', label: '五室及以上' },
  ];

  const RENT_TYPES = [
    { value: '', label: '全部' },
    { value: 'x1', label: '整租' },
    { value: 'x2', label: '合租/单间' },
  ];

  const HOUSE_TYPES = [
    { value: '', label: '不限房屋类型' },
    { value: 'lx1', label: '普通住宅' },
    { value: 'lx4', label: '公寓' },
    { value: 'lx2', label: '别墅' },
    { value: 'lx10', label: '商住两用' },
    { value: 'lx8', label: '老公房' },
    { value: 'lx7', label: '新里洋房' },
    { value: 'lx5', label: '平房' },
    { value: 'lx9', label: '四合院' },
    { value: 'lx6', label: '其他' },
  ];

  const ORIENTATIONS = [
    { value: '', label: '不限朝向' },
    { value: 'tw9', label: '南北' },
    { value: 'tw2', label: '朝南' },
    { value: 'tw1', label: '朝东' },
    { value: 'tw5', label: '东南' },
    { value: 'tw10', label: '东西' },
    { value: 'tw3', label: '朝西' },
    { value: 'tw4', label: '朝北' },
    { value: 'tw6', label: '东北' },
    { value: 'tw7', label: '西南' },
    { value: 'tw8', label: '西北' },
  ];

  // 紧凑格式：[区名, slug, [[商圈名, slug], ...]]
  const RAW_DISTRICTS = [
    ['福田', 'futian', [
      ['八卦岭', 'futian-q-bagualing'], ['笔架山', 'futian-q-bijiashan'], ['保税区', 'futian-q-baoshuiqu'],
      ['百花', 'futian-q-baihuaft'], ['赤尾', 'futian-q-chiwei'], ['车公庙', 'futian-q-chegongmiao'],
      ['彩田村', 'futian-q-caitiancun'], ['福华新村', 'futian-q-fuhuaxincun'], ['福民新村', 'futian-q-fuminxincun'],
      ['福田区委', 'futian-q-futianquwei'], ['福田口岸', 'futian-q-futianzhoubian'], ['福田中心区', 'futian-q-ftzxsz'],
      ['购物公园', 'futian-q-gouwugongyuan'], ['岗厦', 'futian-q-gangxia'], ['华强北', 'futian-q-huaqiang'],
      ['华强南', 'futian-q-huaqiangnan'], ['皇岗', 'futian-q-huanggang'], ['景田北', 'futian-q-jingtian'],
      ['景田南', 'futian-q-jtnsz'], ['莲花村', 'futian-q-lianhuasancun'], ['莲花北', 'futian-q-lianhuabeicun'],
      ['荔枝公园', 'futian-q-lizhigongyuan'], ['农科中心', 'futian-q-nkzxsz'], ['上梅林', 'futian-q-meilin'],
      ['上步', 'futian-q-shangbu'], ['石厦', 'futian-q-shixia'], ['上沙', 'futian-q-shangsha'],
      ['沙尾', 'futian-q-shawei'], ['沙嘴', 'futian-q-shazui'], ['下梅林', 'futian-q-xiameilin'],
      ['香蜜湖', 'futian-q-xiangmihu'], ['新洲', 'futian-q-szxinzhou'], ['下沙', 'futian-q-xiasha'],
      ['园岭', 'futian-q-yuanlingdb'], ['益田村', 'futian-q-yitiancun'], ['竹子林', 'futian-q-zhuzilin'],
    ]],
    ['罗湖', 'luohu', [
      ['布心', 'luohu-q-buxin'], ['蔡屋围', 'luohu-q-caiwuwei'], ['翠竹', 'luohu-q-cuizhu'],
      ['草埔', 'luohu-q-caopu'], ['东门', 'luohu-q-dongmen'], ['东湖', 'luohu-q-donghudb'],
      ['国贸', 'luohu-q-guomaodb'], ['火车站', 'luohu-q-huochezhandb'], ['洪湖', 'luohu-q-honghudb'],
      ['湖贝', 'luohu-q-luohuquwei'], ['黄贝岭', 'luohu-q-huangbeiling'], ['红岗花园', 'luohu-q-hongganghuayuan'],
      ['莲塘', 'luohu-q-liantang'], ['泥岗', 'luohu-q-nigang'], ['清水河', 'luohu-q-qingshuihedb'],
      ['人民南', 'luohu-q-renminnan'], ['水库', 'luohu-q-shuiku'], ['水贝', 'luohu-q-shuibei'],
      ['笋岗', 'luohu-q-sungang'], ['田贝', 'luohu-q-tianbei'], ['文锦渡', 'luohu-q-wenjindu'],
      ['银湖', 'luohu-q-yinhu'],
    ]],
    ['南山', 'nanshan', [
      ['白石洲', 'nanshan-q-baishizhou'], ['大冲', 'nanshan-q-dachong'], ['大学城', 'nanshan-q-nszxqsz'],
      ['后海', 'nanshan-q-houhai'], ['海上世界', 'nanshan-q-haishangshijie'], ['华侨城', 'nanshan-q-huaqiaocheng'],
      ['海岸城', 'nanshan-q-nanshanzhoubian'], ['科技园', 'nanshan-q-kejiyuan'], ['科苑', 'nanshan-q-shendabeimen'],
      ['南油', 'nanshan-q-nanyou'], ['南山地铁口', 'nanshan-q-haiwangdasha'], ['南头', 'nanshan-q-nantou'],
      ['南山医院', 'nanshan-q-nanshanyiyuan'], ['南山中心区', 'nanshan-q-szzhongxinqu'], ['前海', 'nanshan-q-qianhai'],
      ['蛇口', 'nanshan-q-shekou'], ['深圳湾', 'nanshan-q-shenzw'], ['桃源村', 'nanshan-q-taoyuancun'],
      ['桃园', 'nanshan-q-nanxinlukou'], ['西丽', 'nanshan-q-xililu'],
    ]],
    ['宝安', 'baoan', [
      ['宝安中心区', 'baoan-q-baoanzhongxinquba'], ['宝安', 'baoan-q-baoanlu'], ['宝安周边', 'baoan-q-baoanzhoubian'],
      ['宝安机场', 'baoan-q-bajcs'], ['碧头', 'baoan-q-btsz'], ['宝华', 'baoan-q-baohuasz'],
      ['宝体', 'baoan-q-baotisz'], ['碧海湾', 'baoan-q-bhwsz'], ['福永', 'baoan-q-fuyong'],
      ['翻身路', 'baoan-q-fanshenlu'], ['固戍', 'baoan-q-gss'], ['港隆城', 'baoan-q-glcsz'],
      ['后亭', 'baoan-q-htsz'], ['后瑞', 'baoan-q-houruisz'], ['领航城', 'baoan-q-lhcs'],
      ['流塘', 'baoan-q-ltszs'], ['马安山', 'baoan-q-massz'], ['坪洲', 'baoan-q-pzsz'],
      ['桥头', 'baoan-q-qiaots'], ['石岩', 'baoan-q-shiyansz'], ['沙井', 'baoan-q-shajing'],
      ['松岗', 'baoan-q-songgang'], ['桃源居', 'baoan-q-taoyuanju'], ['塘尾', 'baoan-q-twsz'],
      ['西乡', 'baoan-q-xixiangsz'], ['新安', 'baoan-q-xinanlu'],
    ]],
    ['龙华', 'longhuaq', [
      ['大浪', 'longhuaq-q-szdl'], ['观澜', 'longhuaq-q-guanlansz'], ['金地梅陇镇', 'longhuaq-q-szjdmlz'],
      ['锦绣江南', 'longhuaq-q-szjxjn'], ['莱蒙水榭春天', 'longhuaq-q-szlmsxct'], ['龙华区政府', 'longhuaq-q-lhqzfsz'],
      ['龙华中心区', 'longhuaq-q-szlhzxq'], ['龙华', 'longhuaq-q-longhua'], ['龙华周边', 'longhuaq-q-szlhzb'],
      ['梅林关口', 'longhuaq-q-meilinguankou'], ['民治', 'longhuaq-q-minzhi'], ['美丽365花园', 'longhuaq-q-meilihy'],
      ['清湖', 'longhuaq-q-qhsz'], ['深圳北站', 'longhuaq-q-szszbz'], ['万众城', 'longhuaq-q-wzcs'],
      ['油松', 'longhuaq-q-yss'],
    ]],
    ['龙岗', 'longgang', [
      ['爱联', 'longgang-q-ailiansz'], ['坂田', 'longgang-q-bantianq'], ['宝龙', 'longgang-q-baolongabc'],
      ['大运', 'longgang-q-dayunxc'], ['横岗', 'longgang-q-henggang'], ['龙岗中心城', 'longgang-q-longgangzhongxincheng'],
      ['龙岗周边', 'longgang-q-longgangzhoubian'], ['龙城国际', 'longgang-q-lcgjs'], ['南联', 'longgang-q-nls'],
      ['平湖', 'longgang-q-szpinghu'], ['坪地', 'longgang-q-pingdi'], ['同乐', 'longgang-q-tongleabc'],
      ['万科城', 'longgang-q-wankc'],
    ]],
    ['布吉', 'bujisz', [
      ['布吉关', 'bujisz-q-bujiguan'], ['布吉街', 'bujisz-q-bujijie'], ['百鸽笼', 'bujisz-q-keyuan'],
      ['长龙', 'bujisz-q-longzhuhuayuan'], ['丹竹头', 'bujisz-q-szshawan'], ['大芬', 'bujisz-q-dafencun'],
      ['康桥', 'bujisz-q-kangqiaohuayuan'], ['丽湖', 'bujisz-q-szssj'], ['李朗', 'bujisz-q-szyyc'],
      ['木棉湾', 'bujisz-q-szmmw'], ['慢城', 'bujisz-q-mancheng'], ['南岭', 'bujisz-q-sznl'],
      ['上水径', 'bujisz-q-szzhyc'], ['沙湾', 'bujisz-q-swsz'], ['信义', 'bujisz-q-longzhy'],
      ['下水径', 'bujisz-q-szxsj'],
    ]],
    ['光明', 'guangmingx', [
      ['光明', 'guangmingx-q-guangmingsz'], ['公明', 'guangmingx-q-gongmingsz'],
    ]],
    ['坪山', 'pingshanq', [
      ['坑梓', 'pingshanq-q-kexin'], ['坪山', 'pingshanq-q-pingsh'],
    ]],
    ['盐田', 'yantian', [
      ['大梅沙', 'yantian-q-meisha'], ['沙头角', 'yantian-q-shatoujiao'],
      ['小梅沙', 'yantian-q-xiaomeisha'], ['盐田', 'yantian-q-yantiandb'],
    ]],
    ['大鹏新区', 'dapengxinqu', [
      ['大鹏', 'dapengxinqu-q-dapeng'], ['葵涌', 'dapengxinqu-q-kuiyong'], ['南澳', 'dapengxinqu-q-nan'],
    ]],
    ['深圳周边', 'shenzhenzhoubian', [
      ['东莞', 'shenzhenzhoubian-q-dongguanszzb'], ['惠州', 'shenzhenzhoubian-q-huizhouszzb'],
    ]],
  ];

  // 紧凑格式：[线路名, dtCode, [[站名, sCode], ...] | null]
  const RAW_SUBWAY_LINES = [
    ['1号线', 'dt70', [
      ['罗湖', 's3274'], ['国贸', 's3275'], ['老街', 's3276'], ['大剧院', 's3277'], ['科学馆', 's3278'],
      ['华强路', 's3279'], ['岗厦', 's3280'], ['会展中心', 's3281'], ['购物公园', 's3282'], ['香蜜湖', 's3283'],
      ['车公庙', 's3284'], ['竹子林', 's3285'], ['侨城东', 's3286'], ['华侨城', 's3287'], ['世界之窗', 's3288'],
      ['白石洲', 's3289'], ['高新园', 's3290'], ['深大', 's3291'], ['桃园', 's3292'], ['大新', 's3293'],
      ['鲤鱼门', 's3294'], ['前海湾', 's3295'], ['新安', 's3296'], ['宝安中心', 's3297'], ['宝体', 's3298'],
      ['坪洲', 's3299'], ['西乡', 's3300'], ['固戍', 's3301'], ['后瑞', 's3302'], ['机场东', 's3303'],
    ]],
    ['2号线', 'dt71', [
      ['赤湾', 's3304'], ['蛇口港', 's3305'], ['海上世界', 's3306'], ['水湾', 's3307'], ['东角头', 's3308'],
      ['湾厦', 's3309'], ['海月', 's3310'], ['登良', 's3311'], ['后海', 's3312'], ['科苑', 's3313'],
      ['红树湾', 's3314'], ['世界之窗', 's3315'], ['侨城北', 's3316'], ['深康', 's3317'], ['安托山', 's3318'],
      ['侨香', 's3319'], ['香蜜', 's3320'], ['香梅北', 's3321'], ['景田', 's3322'], ['莲花西', 's3323'],
      ['福田', 's3324'], ['市民中心', 's3325'], ['岗厦北站', 's3326'], ['华强北', 's3327'], ['燕南', 's3328'],
      ['大剧院', 's3329'], ['湖贝', 's3330'], ['黄贝岭', 's3331'], ['新秀', 's3332'], ['莲塘口岸', 's10850'],
      ['仙湖路', 's10851'], ['莲塘', 's10852'],
    ]],
    ['3号线', 'dt72', [
      ['福保', 's10859'], ['益田', 's3333'], ['石厦', 's3334'], ['购物公园', 's3335'], ['福田', 's3336'],
      ['少年宫', 's3337'], ['莲花村', 's3338'], ['华新', 's3339'], ['通新岭', 's3340'], ['红岭', 's3341'],
      ['老街', 's3342'], ['晒布', 's3343'], ['翠竹', 's3344'], ['田贝', 's3345'], ['水贝', 's3346'],
      ['草埔', 's3347'], ['布吉', 's3348'], ['木棉湾', 's3349'], ['大芬', 's3350'], ['丹竹头', 's3351'],
      ['六约', 's3352'], ['塘坑', 's3353'], ['横岗', 's3354'], ['永湖', 's3355'], ['荷坳', 's3356'],
      ['大运', 's3357'], ['爱联', 's3358'], ['吉祥', 's3359'], ['龙城广场', 's3360'], ['南联', 's3361'],
      ['双龙', 's3362'], ['梨园站', 's121629'], ['新生站', 's121630'], ['坪西站', 's121624'],
      ['低碳城站', 's121626'], ['白石塘站', 's121625'], ['富坪站', 's121627'], ['坪地六联站', 's121628'],
    ]],
    ['4号线', 'dt73', [
      ['牛湖', 's10860'], ['观澜湖', 's10861'], ['松元厦', 's10862'], ['观澜', 's10863'], ['长湖', 's10864'],
      ['茜坑', 's10865'], ['竹村', 's10866'], ['清湖北', 's10867'], ['清湖', 's3363'], ['龙华', 's3364'],
      ['龙胜', 's3365'], ['上塘', 's3366'], ['红山', 's3367'], ['深圳北站', 's3368'], ['白石龙', 's3369'],
      ['民乐', 's3370'], ['上梅林', 's3371'], ['莲花北', 's3372'], ['少年宫', 's3373'], ['市民中心', 's3374'],
      ['会展中心', 's3375'], ['福民', 's3376'], ['福田口岸', 's3377'],
    ]],
    ['5号线', 'dt74', [
      ['大剧院', 's124088'], ['东门', 's124087'], ['湖贝', 's124086'], ['黄贝岭', 's3378'], ['怡景', 's3379'],
      ['太安', 's3380'], ['布心', 's3381'], ['百鸽笼', 's3382'], ['布吉', 's3383'], ['长龙', 's3384'],
      ['下水径', 's3385'], ['上水径', 's3386'], ['杨美', 's3387'], ['坂田', 's3388'], ['五和', 's3389'],
      ['民治', 's3390'], ['深圳北站', 's3391'], ['长岭陂', 's3392'], ['塘朗', 's3393'], ['大学城', 's3394'],
      ['西丽', 's3395'], ['留仙洞', 's3396'], ['兴东', 's3397'], ['洪浪北', 's3398'], ['灵芝', 's3399'],
      ['翻身', 's3400'], ['宝安中心', 's3401'], ['宝华', 's3402'], ['临海', 's3403'], ['前海湾', 's3404'],
      ['桂湾', 's10509'], ['前湾', 's10507'], ['前湾公园', 's10511'], ['妈湾', 's10512'], ['铁路公园', 's10508'],
      ['荔湾', 's10506'], ['赤湾', 's10510'],
    ]],
    ['6号线', 'dt1036', [
      ['科学馆站', 's10753'], ['通新岭站', 's10744'], ['体育中心站', 's10743'], ['八卦岭站', 's10756'],
      ['银湖站', 's10754'], ['翰岭站', 's10748'], ['梅林关站', 's10747'], ['深圳北站', 's10757'],
      ['红山站', 's10752'], ['上芬站', 's10750'], ['元芬站', 's10745'], ['阳台山东站', 's10758'],
      ['官田站', 's10751'], ['上屋站', 's10749'], ['长圳站', 's10746'], ['凤凰城站', 's10755'],
      ['光明大街站', 's10761'], ['光明站', 's10766'], ['科学公园站', 's10759'], ['楼村站', 's10762'],
      ['红花山站', 's10769'], ['公明广场站', 's10760'], ['合水口站', 's10767'], ['薯田埔站', 's10763'],
      ['松岗公园站', 's10765'], ['溪头站', 's10764'], ['松岗站', 's10768'],
    ]],
    ['7号线', 'dt75', [
      ['太安', 's3405'], ['田贝', 's3406'], ['洪湖', 's3407'], ['笋岗', 's3408'], ['红岭北', 's3409'],
      ['八卦岭', 's3410'], ['黄木岗', 's3411'], ['华新', 's3412'], ['华强北', 's3413'], ['华强南', 's3414'],
      ['赤尾', 's3415'], ['皇岗口岸', 's3417'], ['福民', 's3418'], ['皇岗村', 's3419'], ['石厦', 's3420'],
      ['沙尾', 's3421'], ['上沙', 's3422'], ['车公庙', 's3423'], ['农林', 's3424'], ['安托山', 's3425'],
      ['深云', 's3426'], ['桃源村', 's3427'], ['龙井', 's3428'], ['珠光', 's3429'], ['茶光', 's3430'],
      ['西丽', 's3431'], ['西丽湖', 's3432'], ['北大', 's121635'], ['深大丽湖', 's121634'],
    ]],
    ['8号线', 'dt1039', [
      ['梧桐山南', 's10853'], ['沙头角', 's10854'], ['海山', 's10855'], ['盐田港西', 's10856'],
      ['深外高中', 's10857'], ['盐田路', 's10858'], ['洪安围站', 's121636'], ['盐田墟站', 's121637'],
      ['大梅沙站', 's121638'], ['小梅沙站', 's121639'],
    ]],
    ['9号线', 'dt76', [
      ['前湾', 's10648'], ['梦海', 's10651'], ['怡海', 's10652'], ['荔林', 's10654'], ['南油西', 's10657'],
      ['南油', 's10649'], ['南山书城', 's10653'], ['深大南', 's10655'], ['粤海门', 's10656'], ['高新南', 's10650'],
      ['红树湾南', 's3454'], ['深湾', 's3453'], ['深圳湾公园', 's3452'], ['下沙', 's3451'], ['车公庙', 's3450'],
      ['香梅', 's3449'], ['景田', 's3448'], ['梅景', 's3447'], ['下梅林', 's3446'], ['梅村', 's3445'],
      ['上梅林', 's3444'], ['孖岭', 's3443'], ['银湖', 's3442'], ['泥岗', 's3441'], ['红岭北', 's3440'],
      ['园岭', 's3439'], ['红岭', 's3438'], ['红岭南', 's3437'], ['鹿丹村', 's3436'], ['人民南', 's3435'],
      ['向西村', 's3434'], ['文锦', 's3433'],
    ]],
    ['10号线', 'dt1037', [
      ['福田口岸站', 's10775'], ['福民站', 's10780'], ['岗厦站', 's10787'], ['岗厦北站', 's120941'],
      ['莲花村站', 's10772'], ['冬瓜岭站', 's10776'], ['孖岭站', 's10770'], ['雅宝站', 's10789'],
      ['南坑站', 's10773'], ['光雅园站', 's10777'], ['五和站', 's10783'], ['坂田北站', 's10791'],
      ['贝尔路站', 's10774'], ['华为站', 's10792'], ['岗头站', 's10781'], ['雪象站', 's10790'],
      ['甘坑站', 's10782'], ['凉帽山站', 's10778'], ['上李朗站', 's10785'], ['木古站', 's10786'],
      ['华南城站', 's10771'], ['禾花站', 's10784'], ['平湖站', 's10779'], ['双拥街站', 's10788'],
    ]],
    ['11号线', 'dt69', [
      ['红岭南', 's124085'], ['华强南', 's123686'], ['福星', 's123685'], ['岗厦北站', 's120940'],
      ['福田', 's3256'], ['车公庙', 's3257'], ['红树湾南', 's3258'], ['后海', 's3259'], ['南山', 's3260'],
      ['前海湾', 's3261'], ['宝安', 's3262'], ['碧海湾', 's3263'], ['机场', 's3264'], ['机场北', 's3265'],
      ['福永', 's3266'], ['桥头', 's3267'], ['塘尾', 's3268'], ['马安山', 's3269'], ['沙井', 's3270'],
      ['后亭', 's3271'], ['松岗', 's3272'], ['碧头', 's3273'],
    ]],
    ['12号线', 'dt1004', [
      ['左炮台东', 's120617'], ['太子湾', 's120619'], ['海上世界', 's120618'], ['花果山', 's120620'],
      ['四海', 's120621'], ['南油', 's120622'], ['南光', 's120623'], ['南山', 's120624'], ['桃园', 's120625'],
      ['南头古城', 's120626'], ['中山公园', 's120627'], ['同乐南', 's120628'], ['新安公园', 's120629'],
      ['灵芝', 's120630'], ['上川', 's120631'], ['流塘', 's120632'], ['宝安客运站', 's120633'],
      ['宝田一路', 's120634'], ['平峦山', 's120635'], ['西乡桃源', 's120636'], ['钟屋南', 's120637'],
      ['黄田', 's120638'], ['兴围', 's120639'], ['机场东', 's120640'], ['福围', 's120641'],
      ['怀德', 's120642'], ['福永', 's120643'], ['桥头西', 's120644'], ['福海西', 's120645'],
      ['国展', 's120646'], ['国展北', 's120647'], ['海上田园南', 's120648'], ['海上田园东', 's120649'],
      ['蚝乡', 's121640'], ['沙蚝', 's121641'], ['沙井古墟', 's121643'], ['步涌', 's121642'],
      ['朗下', 's121645'], ['松岗', 's121644'],
    ]],
    ['13号线', 'dt12091', [
      ['东角头', 's121646'], ['歌剧院', 's121647'], ['日出剧场', 's121648'], ['深圳湾口岸', 's121651'],
      ['人才公园', 's121649'], ['后海', 's121650'], ['科苑', 's121652'], ['粤海门', 's121653'],
      ['深大', 's121654'], ['高新中', 's121655'], ['高新北', 's121656'], ['西丽高铁站', 's121657'],
      ['石鼓', 's121658'], ['留仙洞', 's121659'], ['百旺', 's121660'], ['应人石', 's121661'],
      ['罗租', 's121662'], ['石岩', 's121663'], ['上屋', 's121664'], ['红坳公园', 's121665'],
      ['光明城', 's121666'], ['德雅路', 's121667'], ['凤凰城', 's121668'], ['月亮路', 's121669'],
      ['将围', 's121670'], ['新庄', 's121671'], ['公明广场', 's121672'], ['上村', 's121673'],
      ['下村', 's121674'], ['李松蓢', 's121675'],
    ]],
    ['14号线', 'dt12043', null],
    ['16号线', 'dt12093', null],
    ['20号线', 'dt1003', [
      ['会展城', 's10085'], ['国展北站', 's10087'], ['国展站', 's10088'], ['国展南站', 's10084'], ['机场北站', 's10086'],
    ]],
    ['6号线支线', 'dt12045', null],
    ['坪山云巴1号线', 'dt12205', null],
    ['龙华有轨电车(新澜-清湖)', 'dt12204', null],
    ['龙华有轨电车(清湖-下围)', 'dt12203', null],
  ];

  const ORIGIN = 'https://sz.zu.anjuke.com';

  const SZ_DISTRICTS = RAW_DISTRICTS.map(([label, slug, subs]) => ({
    label,
    slug,
    baseUrl: `${ORIGIN}/fangyuan/${slug}/`,
    subAreas: subs.map(([subLabel, subSlug]) => ({
      label: subLabel,
      slug: subSlug,
      baseUrl: `${ORIGIN}/fangyuan/${subSlug}/`,
    })),
  }));

  const SZ_SUBWAY_LINES = RAW_SUBWAY_LINES.map(([label, code, stations]) => ({
    label,
    code,
    baseUrl: `${ORIGIN}/ditie/${code}/`,
    stations: Array.isArray(stations)
      ? stations.map(([stLabel, stCode]) => ({
          label: stLabel,
          code: stCode,
          lineCode: code,
          baseUrl: `${ORIGIN}/ditie/${code}-${stCode}/`,
        }))
      : null,
  }));

  globalScope.AJKSzCatalog = {
    ORIGIN,
    RENT_PRESETS,
    ROOM_TYPES,
    RENT_TYPES,
    HOUSE_TYPES,
    ORIENTATIONS,
    SZ_DISTRICTS,
    SZ_SUBWAY_LINES,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
