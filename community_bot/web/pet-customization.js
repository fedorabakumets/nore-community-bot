'use strict';
window.NoraPetStyle = (() => {
  const ids = new Set(['cushion','basket','lamp','fern','scarf','collar','crown','halo']);
  const kinds = new Set(['cat','dog','dragon','fox','raccoon']);
  const slots = ['furniture','decor','accessory'];
  const tr = (ru,en) => NoraI18n.language === 'en' ? en : ru;
  const text = (ru,en) => esc(tr(ru,en));
  const art = id => '/pet-art/companion/' + encodeURIComponent(id) + '.webp?v=models-2';
  const itemName = item => esc(NoraI18n.language === 'en' ? item.en : item.label);
  let view='home', identity='', selected='', category='accessory', ownedOnly=false, saving=false;
  let gallery={items:[],offset:0,next:null,q:'',loading:false,error:''}, comparison=null, requestId=0;
  const catalog = () => data.pet?.room?.catalog || [];
  const equipment = p => ({...(p.room?.equipped || p.equipped || {})});
  function dressed(p, image, interactive=true, outfit=equipment(p)) {
    const accessory=outfit.accessory;
    if(ids.has(accessory)) {
      const head = ['crown','halo'].includes(accessory);
      const placement = head ? 'x="75" y="29" width="80" height="46"' : 'x="77" y="140" width="76" height="35"';
      const decoration=`<image class="pc-worn-item pc-worn-${accessory}" href="${art(accessory)}" ${placement} preserveAspectRatio="xMidYMid meet"/>`;
      image = head ? image.replace(' </g>\n</g>\n<g aria-hidden=', decoration+' </g>\n</g>\n<g aria-hidden=')
        : image.replace('<g class="ps-head">',decoration+'<g class="ps-head">');
    }
    const kind = kinds.has(p.species) ? p.species : '';
    const pose = p.sleeping ? 'sleep' : p.needs_care || p.mood < 45 ? 'sad' : 'happy';
    const premium=['crown','halo'].includes(accessory);
    const tag=interactive ? 'button' : 'div';
    return `<div class="pc-dressed-pet" data-outfit="${premium ? accessory : ''}">
      ${ids.has(outfit.furniture) ? `<img class="pc-placed pc-placed-furniture" data-equipped="${outfit.furniture}" src="${art(outfit.furniture)}" alt="">` : ''}
      ${ids.has(outfit.decor) ? `<span class="pc-placed pc-placed-decor" data-equipped="${outfit.decor}"><img src="${art(outfit.decor)}" alt=""></span>` : ''}
      <${tag} class="pc-sticker ${interactive ? 'pc-pet-touch' : 'pc-pet-still'}" data-species="${kind}" data-pet-pose="${pose}"
        ${interactive ? `type="button" data-pet-touch aria-label="${text('Погладить питомца. Удерживай, чтобы приласкать.','Pet your companion. Hold to cuddle.')}" ${p.enabled ? '' : 'disabled'}` : 'aria-hidden="true"'}>${image}</${tag}>
      ${premium ? '<span class="pc-outfit-sparkles" aria-hidden="true">✦<i>✧</i></span>' : ''}
    </div>`;
  }
  function portrait(p,outfit) {
    const svg=window.NoraPetSticker?.(p.species)||'';
    return dressed(p,svg,false,outfit||equipment(p));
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
      <div class="pc-fitting"><div class="pc-fitting-label">${item&&!equipped?text('Примерка · ещё не сохранено','Preview · not saved'):text('Твой питомец','Your pet')}</div>${portrait(p,outfit)}<h1>${esc(p.name)}</h1></div>
      <div class="pc-style-tabs" role="group" aria-label="${text('Категории предметов','Item categories')}">${slots.map(slot=>`<button type="button" data-pet-style-slot="${slot}" aria-pressed="${category===slot}">${esc(titles[slot])}</button>`).join('')}</div>
      <div class="pc-style-filter"><button type="button" class="text-btn" data-pet-owned-only aria-pressed="${ownedOnly}">${ownedOnly?'✓ ':''}${text('Мои предметы','My items')}</button><span>${number(data.user.cookies)} 🍪</span></div>
      <div class="pc-style-purchase" role="group" aria-label="${text('Выбранный предмет','Selected item')}">
        ${item?`<div><strong>${itemName(item)}</strong><small>${equipped?text('Уже на питомце','Already equipped'):item.owned?text('Смена бесплатна','Free to equip'):canAfford?text('Покупка за печеньки','Purchase with cookies'):text('Не хватает печенек','Not enough cookies')}</small></div><button type="button" class="pc-cta" data-pet-style-apply ${saving||!p.enabled||!canAfford?'disabled':''}>${equipped?text('Снять','Remove'):item.owned?text('Надеть','Equip'):text('Купить','Buy')+' · '+number(item.price)+' 🍪'}</button>`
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
  return {dressed,actions,panel,screen};
})();
