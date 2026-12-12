'use strict';
window.NoraPetStyle = (() => {
  const ids = new Set(['cushion','basket','lamp','fern','scarf','collar','crown','halo']);
  const kinds = new Set(['cat','dog','dragon','fox','raccoon']);
  const slots = ['furniture','decor','accessory'];
  const tr = (ru,en) => NoraI18n.language === 'en' ? en : ru;
  const text = (ru,en) => esc(tr(ru,en));
  const art = id => '/pet-art/companion/' + encodeURIComponent(id) + '.webp?v=studio-1';
  const itemName = item => esc(NoraI18n.language === 'en' ? item.en : item.label);
  let view='home', identity='', selected='', category='accessory', ownedOnly=false, saving=false;
  let gallery={items:[],offset:0,next:null,q:'',loading:false,error:''}, comparison=null, requestId=0;
  const catalog = () => data.pet?.room?.catalog || [];
  const equipment = p => ({...(p.room?.equipped || p.equipped || {})});
  function profileBadge(p, own = false) {
    if (!p || !kinds.has(p.species)) return '';
    const art = window.NoraPetSticker?.(p.species, ornament(p.species, equipment(p).accessory, false));
    if (!art) return '';
    const label = tr('Открыть питомца', 'Open pet') + ': ' + p.name;
    return `<button type="button" class="pc-profile-pet-badge pc-sticker" data-species="${p.species}"
      ${own ? 'data-tab="pet"' : 'data-profile-pet'} title="${esc(label)}" aria-label="${esc(label)}">${art}</button>`;
  }

  function publicView(p, owner) {
    return `<section class="pc-public-pet" id="person-pet" tabindex="-1">
      <button type="button" class="text-btn" data-profile-pet-back>‹ ${text('К профилю','Back to profile')}</button>
      ${portrait(p, equipment(p), true)}
      <h2>${esc(p.name)}</h2>
      <p class="sub">${text('Питомец','Companion')} · ${esc(owner)} · ${text('Уровень','Level')} ${number(p.level || 1)}</p>
    </section>`;
  }

  const placements = {
    scarf: [79, 139, 73, 35], collar: [85, 140, 62, 33],
    crown: [83, 28, 73, 50], halo: [77, 20, 84, 37],
  };
  const headLift = {fox: 4, cat: 4, dog: 0, dragon: 8, raccoon: 0};
  const premium = new Set(['crown', 'halo']);

  function ornament(kind, accessory, motion) {
    if (!Object.hasOwn(placements, accessory)) return {};
    const [x, baseline, width, height] = placements[accessory];
    const onHead = premium.has(accessory);
    const y = baseline - (onHead ? headLift[kind] || 0 : 0);
    const source = art(accessory === 'scarf' ? 'scarf-fit' : accessory);
    const image = `<image class="pc-worn-item pc-worn-${accessory}" href="${source}" x="${x}" y="${y}"
      width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`;
    if (!onHead) return {neck: image};
    if (!motion) return {head: image};
    const spark = 'M0-5Q.65-.65 5 0Q.65.65 0 5Q-.65.65-5 0Q-.65-.65 0-5Z';
    const details = accessory === 'crown'
      ? `<g transform="translate(100 ${y + 22})"><path class="pc-jewel-flare" d="${spark}"/></g>
         <g transform="translate(137 ${y + 36})"><path class="pc-jewel-flare pc-flare-delay" d="${spark}"/></g>`
      : `<g class="pc-moon-orbit" transform="translate(118 ${y + 23}) rotate(-8)">
           <ellipse class="pc-moon-trace" rx="41" ry="10" pathLength="100"/>
           <path class="pc-moon-spark" d="${spark}" transform="translate(41 0) scale(.8)"/>
         </g>`;
    return {head: `<g class="pc-head-ornament pc-head-${accessory}">${image}${details}</g>`};
  }

  function dressed(p, fallback = '', interactive = true, outfit = equipment(p), fitting = false) {
    const kind = kinds.has(p.species) ? p.species : '';
    const accessory = outfit.accessory;
    const motion = interactive || fitting;
    const image = window.NoraPetSticker?.(kind, ornament(kind, accessory, motion)) || fallback;
    const pose = p.sleeping ? 'sleep' : p.needs_care || p.mood < 45 ? 'sad' : 'happy';
    const tag = interactive ? 'button' : 'div';
    const furniture = ['cushion', 'basket'].includes(outfit.furniture) ? outfit.furniture : '';
    const decor = ['lamp', 'fern'].includes(outfit.decor) ? outfit.decor : '';
    return `<div class="pc-dressed-pet" data-furniture="${furniture}" data-pet-motion="${motion}">
      ${furniture ? `<span class="pc-placed pc-placed-furniture" data-equipped="${furniture}"><img src="${art(furniture)}" alt=""></span>` : ''}
      ${decor ? `<span class="pc-placed pc-placed-decor" data-equipped="${decor}"><img src="${art(decor)}" alt=""></span>` : ''}
      <${tag} class="pc-sticker ${interactive ? 'pc-pet-touch' : 'pc-pet-still'}" data-species="${kind}" data-pet-pose="${pose}"
        ${interactive ? `type="button" data-pet-touch aria-label="${text('Погладить питомца. Удерживай, чтобы приласкать.','Pet your companion. Hold to cuddle.')}" ${p.enabled ? '' : 'disabled'}` : 'aria-hidden="true"'}>${image}</${tag}>
    </div>`;
  }

  function portrait(p, outfit = equipment(p), fitting = false) {
    return dressed(p, '', false, outfit, fitting);
  }

  function actions() {
    return `<div class="pc-style-actions"><button type="button" class="pc-cta" data-pet-customize>${text('Настроить','Customize')}</button><button type="button" class="pc-cta" data-pet-gallery>${text('Чужие питомцы','Other pets')}</button></div>`;
  }
  function setView(next) { view=next;selected='';comparison=null;requestId++;render(); }
  function panel(p) {
    return `<div class="pc-style-intro"><p>${text('Примеряй предметы перед покупкой. Купленные вещи можно менять бесплатно.','Try items before buying. Switch owned items for free.')}</p>${actions()}${window.NoraPetSendoff?.shelf(p)||''}</div>`;
  }
  function editor(p) {
    const c=catalog(),item=c.find(i=>i.id===selected), outfit=equipment(p);
    if(item)outfit[item.slot]=item.id;
    const equipped = item && equipment(p)[item.slot]===item.id;
    const titles={accessory:tr('Украшения','Accessories'),furniture:tr('Место отдыха','Resting place'),decor:tr('Рядом','Around your pet')};
    const chosen=c.find(i=>i.id===equipment(p)[category]);
    const canAfford=!item||item.owned||Number(data.user.cookies)>=item.price;
    return `<div class="pc pc-profile pc-style-editor">
      <div class="pc-style-heading"><button type="button" class="text-btn" data-pet-style-home>‹ ${text('Питомец','Pet')}</button><h2>${text('Оформление','Appearance')}</h2><button type="button" class="text-btn" data-pet-gallery>${text('Сравнить','Compare')}</button></div>
      <div class="pc-fitting"><div class="pc-fitting-label">${item&&!equipped?text('Примерка · ещё не сохранено','Preview · not saved'):text('Твой питомец','Your pet')}</div>${portrait(p,outfit,true)}<h1>${esc(p.name)}</h1></div>
      <div class="pc-style-tabs" role="group" aria-label="${text('Категории предметов','Item categories')}">${slots.map(slot=>`<button type="button" data-pet-style-slot="${slot}" aria-pressed="${category===slot}">${esc(titles[slot])}</button>`).join('')}</div>
      <div class="pc-style-filter"><button type="button" class="text-btn" data-pet-owned-only aria-pressed="${ownedOnly}">${ownedOnly?'✓ ':''}${text('Мои предметы','My items')}</button><span>${number(data.user.cookies)} 🍪</span></div>
      <div class="pc-style-purchase" role="group" aria-label="${text('Выбранный предмет','Selected item')}">
        ${item?`<div><strong>${itemName(item)}</strong><small>${equipped?text('Уже на питомце','Already equipped'):item.owned?text('Смена бесплатна','Free to equip'):canAfford?text('Покупка за печеньки','Purchase with cookies'):text('Не хватает печенек','Not enough cookies')}</small></div><div class="pc-purchase-buttons"><button type="button" class="pc-cta" data-pet-style-apply ${saving||!p.enabled||!canAfford?'disabled':''}>${equipped?text('Снять','Remove'):item.owned?text('Надеть','Equip'):text('Купить','Buy')+' · '+number(item.price)+' 🍪'}</button><button type="button" class="text-btn" data-pet-inspect="${esc(item.id)}">${text('Рассмотреть','Inspect')}</button></div>`
        :`<p>${text('Нажми на предмет, чтобы примерить.','Tap an item to try it on.')}</p>${chosen?`<button type="button" class="text-btn" data-pet-clear-slot="${category}" ${saving||!p.enabled?'disabled':''}>${text('Убрать выбранное','Remove equipped item')}</button>`:''}`}
      </div>
      <div class="pc-style-items">${c.filter(i=>i.slot===category&&(!ownedOnly||i.owned)).map(i=>`<button type="button" class="pc-style-item" data-pet-try="${esc(i.id)}" aria-pressed="${selected===i.id}" ${saving?'disabled':''}>
        <span class="pc-item-art" data-premium="${!!i.premium}"><img src="${art(i.id)}" alt="" width="100" height="100"></span><strong>${itemName(i)}</strong><small>${equipment(p)[i.slot]===i.id?text('Выбрано','Equipped'):i.owned?text('Куплено','Owned'):number(i.price)+' 🍪'}</small>${i.premium?`<span class="pc-premium-label">${text('С эффектом','With effects')}</span>`:''}</button>`).join('') || `<p class="pc-hint">${text('Здесь пока нет купленных предметов.','No owned items in this category yet.')}</p>`}</div>
      <button type="button" class="pc-cta" data-pet-style-home>${text('Готово','Done')}</button>
    </div>`;
  }
  function galleryScreen() {
    return `<div class="pc pc-profile pc-pet-gallery"><div class="pc-style-heading"><button type="button" class="text-btn" data-pet-customize>‹ ${text('Оформление','Appearance')}</button><h2>${text('Питомцы Норы','Nora pets')}</h2><button type="button" class="text-btn" data-pet-style-home>${text('Закрыть','Close')}</button></div>
      <p class="pc-hint">${text('Посмотри образы и сравни со своим. Питомец виден вместе с фото профиля.','Explore looks and compare with your pet. Pet visibility follows the profile photo.')}</p>
      <form id="pet-gallery-search" class="pc-gallery-search"><input name="q" type="search" maxlength="48" value="${esc(gallery.q)}" placeholder="${text('Имя владельца или питомца','Owner or pet name')}" aria-label="${text('Поиск питомцев','Search pets')}"><button type="submit" class="text-btn">${text('Найти','Search')}</button></form>
      ${gallery.loading?`<p class="pc-hint" role="status">${text('Загружаем питомцев…','Loading pets…')}</p>`:''}
      ${gallery.error?`<p class="pc-hint" role="alert">${esc(gallery.error)}</p><button class="pc-cta" data-pet-gallery>${text('Повторить','Try again')}</button>`:''}
      <div class="pc-gallery-grid">${gallery.items.map(entry=>`<button type="button" class="pc-gallery-card" data-pet-compare="${entry.owner.id}">${portrait(entry.pet)}<strong>${esc(entry.pet.name)}</strong><small>${esc(entry.owner.name)}</small><span>${text('Сравнить','Compare')} ↗</span></button>`).join('')}</div>
      ${!gallery.loading&&!gallery.error&&!gallery.items.length?`<p class="pc-hint">${text('Питомцев не найдено. Попробуй другое имя или загляни позже.','No pets found. Try another name or check back later.')}</p>`:''}
      ${gallery.next!==null?`<button class="pc-cta" data-pet-gallery-more ${gallery.loading?'disabled':''}>${text('Ещё питомцы','More pets')}</button>`:''}</div>`;
  }
  function comparisonScreen(p) {
    const other=comparison;
    return `<div class="pc pc-profile pc-pet-comparison"><div class="pc-style-heading"><button type="button" class="text-btn" data-pet-gallery>‹ ${text('Питомцы','Pets')}</button><h2>${text('Сравнение','Compare')}</h2><button type="button" class="text-btn" data-pet-style-home>${text('Закрыть','Close')}</button></div>
      <div class="pc-compare-pair">${[[p,tr('Твой питомец','Your pet'),p.development?.level],[other.pet,other.owner.name,other.pet.level]].map(([pet,owner,level])=>`<section class="pc-compare-one">${portrait(pet)}<h2>${esc(pet.name)}</h2><p>${esc(owner)}</p><small>${text('Уровень','Level')} ${number(level||1)}</small><ul>${Object.values(equipment(pet)).filter(id=>ids.has(id)).map(id=>`<li>${itemName(catalog().find(i=>i.id===id)||{label:id,en:id})}</li>`).join('')||`<li>${text('Без предметов','No items')}</li>`}</ul></section>`).join('')}</div>
      <h3>${text('Предметы этого образа','Items in this look')}</h3><div class="pc-look-items">${Object.values(equipment(other.pet)).filter(id=>ids.has(id)).map(id=>`<button type="button" class="pc-look-item" data-pet-inspire="${id}"><img width="54" height="54" src="${art(id)}" alt=""><span>${itemName(catalog().find(i=>i.id===id)||{label:id,en:id})}</span><small>${text('Примерить','Try on')}</small></button>`).join('')||`<p class="pc-hint">${text('Пока без украшений','No decorations yet')}</p>`}</div></div>`;
  }
  function screen(p) {
    const next=data.user?.user_id+':'+p.created_at;
    if(identity!==next) {identity=next;view='home';selected='';comparison=null;requestId++;}
    if(view==='editor')return editor(p);
    if(view==='gallery')return galleryScreen();
    if(view==='compare'&&comparison)return comparisonScreen(p);
    return null;
  }
  async function loadGallery(more=false) {
    const token=++requestId, ownerIdentity=identity;
    view='gallery';gallery.loading=true;gallery.error='';
    if(!more){gallery.items=[];gallery.offset=0;gallery.next=null;}
    const offset=more?gallery.next:0;
    render();
    try {
      const result=await api('pet/gallery?offset='+offset+'&q='+encodeURIComponent(gallery.q));
      if(token!==requestId||ownerIdentity!==identity||tab!=='pet')return;
      gallery.items=more?[...gallery.items,...result.items]:result.items;gallery.next=result.next_offset;
    } catch(e) {if(token===requestId)gallery.error=e.message;}
    finally {if(token===requestId){gallery.loading=false;if(tab==='pet'&&view==='gallery')render();}}
  }
  async function compare(uid,button) {
    const token=++requestId;button.disabled=true;
    try {
      const result=await api('pet/gallery?target='+encodeURIComponent(uid));
      if(token!==requestId||tab!=='pet')return;
      const entry=result.items.find(i=>String(i.owner.id)===String(uid));
      if(!entry) {toast(tr('Этот питомец больше недоступен','This pet is no longer available'));await loadGallery();return;}
      comparison=entry;view='compare';render();
    }catch(e){toast(e.message);}finally{if(button.isConnected)button.disabled=false;}
  }
  function inspectItem(id) {
    const item = catalog().find(entry => entry.id === id);
    if (!item || !ids.has(item.id)) return;
    const source = '/pet-art/companion/' + item.id + '-turn.webp?v=studio-1';
    sheet(`<section class="pc pc-item-inspection">
      <h2>${itemName(item)}</h2>
      <div class="pc-item-turn" aria-hidden="true"><img class="pc-turn-fallback" src="${art(item.id)}" alt="">
        <img class="pc-turn-frames" src="${source}" alt="" hidden draggable="false"></div>
      <label>${text('Поворот предмета','Rotate item')}
        <input type="range" min="0" max="11" step="1" value="0" disabled></label>
    </section>`);
    const panel = document.querySelector('#sheet .pc-item-inspection');
    const stage = panel?.querySelector('.pc-item-turn');
    if (!stage) return;
    const atlas = stage.querySelector('.pc-turn-frames');
    const fallback = stage.querySelector('.pc-turn-fallback');
    const slider = panel.querySelector('input');
    const frameCount = 12;
    let drag = null;
    function update(value) {
      const frame = (value % frameCount + frameCount) % frameCount;
      atlas.style.transform = `translate(${-25 * (frame % 4)}%, ${-100 / 3 * Math.floor(frame / 4)}%)`;
      slider.value = frame;
      slider.setAttribute('aria-valuetext', `${frame * 30}°`);
    }
    function ready() {
      if (!atlas.naturalWidth) return;
      atlas.hidden = false;
      fallback.hidden = true;
      slider.disabled = false;
      stage.dataset.ready = 'true';
      update(0);
    }
    atlas.addEventListener('load', ready, {once:true});
    if (atlas.complete) ready();
    slider.addEventListener('input', () => update(slider.valueAsNumber));
    stage.addEventListener('pointerdown', event => {
      if (slider.disabled || !event.isPrimary || event.button !== 0) return;
      drag = {id:event.pointerId, x:event.clientX, frame:slider.valueAsNumber};
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) update(drag.frame + Math.round((event.clientX - drag.x) / 18));
    });
    stage.addEventListener('lostpointercapture', () => { drag = null; });
  }

  async function applyItem(button,clearSlot) {
    if(busy||saving||!data.pet?.enabled)return;
    const item=catalog().find(i=>i.id===selected),ownerIdentity=identity;
    if(!item&&!clearSlot)return;
    saving=true;button.disabled=true;
    try {
      const equipped=item&&equipment(data.pet)[item.slot]===item.id;
      if(clearSlot||equipped||item.owned) {
        const result=await perform('pet/room',clearSlot||equipped?{action:'remove',slot:clearSlot||item.slot}:{action:'equip',item:item.id},button);
        if(result?.ok)selected='';
      } else {
        const quote=await api('pet/room',{action:'prepare',item:item.id});
        if(ownerIdentity!==identity||tab!=='pet'||view!=='editor'||selected!==item.id)return;
        sheet(`<section class="pc pc-style-confirm"><h2>${text('Купить предмет?','Buy this item?')}</h2><img src="${art(item.id)}" width="140" height="120" alt=""><strong>${itemName(item)}</strong><p>${number(quote.price)} 🍪</p><p class="pc-hint">${text('После покупки сразу появится на питомце.','It will be equipped immediately after purchase.')}</p><button type="button" class="primary" id="pet-style-pay">${text('Купить','Buy')} · ${number(quote.price)} 🍪</button></section>`);
        document.querySelector('#pet-style-pay').onclick=async event=>{
          if(busy)return;
          const result=await perform('pet/room',{action:'buy',token:quote.token},event.currentTarget);
          if(result?.ok){selected='';if(tab==='pet')render();}
        };
      }
    }catch(e){toast(e.message);}finally{saving=false;if(button.isConnected)button.disabled=false;if(tab==='pet'&&view==='editor'&&!document.querySelector('#sheet')?.open)render();}
  }
  document.addEventListener('click',event=>{
    const b=event.target.closest?.('button');if(!b||b.disabled||tab!=='pet')return;
    if(b.hasAttribute('data-pet-customize')){setView('editor');return;}
    if(b.hasAttribute('data-pet-style-home')){setView('home');return;}
    if(b.hasAttribute('data-pet-gallery')){void loadGallery();return;}
    if(b.hasAttribute('data-pet-gallery-more')){if(!gallery.loading)void loadGallery(true);return;}
    if(b.dataset.petInspect){inspectItem(b.dataset.petInspect);return;}
    if(b.dataset.petCompare){void compare(b.dataset.petCompare,b);return;}
    if(b.dataset.petStyleSlot){category=b.dataset.petStyleSlot;selected='';render();return;}
    if(b.hasAttribute('data-pet-owned-only')){ownedOnly=!ownedOnly;selected='';render();return;}
    if(b.dataset.petTry||b.dataset.petInspire){
      const item=catalog().find(i=>i.id===(b.dataset.petTry||b.dataset.petInspire));
      if(item){selected=item.id;category=item.slot;view='editor';if(b.dataset.petInspire)ownedOnly=false;requestId++;render();}return;
    }
    if(b.hasAttribute('data-pet-style-apply')||b.dataset.petClearSlot)void applyItem(b,b.dataset.petClearSlot);
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='pet-gallery-search'||tab!=='pet')return;
    event.preventDefault();gallery.q=new FormData(event.target).get('q').trim();void loadGallery();
  });
  return {dressed,actions,panel,screen,profileBadge,publicView};
})();
