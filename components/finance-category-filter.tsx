"use client";
import {useState} from "react";
export function FinanceCategoryFilter({categories,items,category,item,withItems}:{categories:string[];items:{id:string;name:string;category:string}[];category:string;item:string;withItems:boolean}){
 const [selected,setSelected]=useState(category),[selectedItem,setSelectedItem]=useState(item);
 return <><label>Categoria<select className="select" name="categoria" value={selected} onChange={e=>{setSelected(e.target.value);setSelectedItem("");}}><option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 {withItems&&<label>Item da categoria<select className="select" name="item" value={selectedItem} onChange={e=>setSelectedItem(e.target.value)}><option value="">Todos</option>{items.filter(i=>!selected||i.category===selected).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}</>;
}
