import { bannerArt } from "@/lib/weekly-banner";

export default function WeeklyReportBanner({program}:{program:string}) {
  const imageStyle={display:"block",width:"100%",height:"auto",border:0} as const;
  return <table data-weekly-banner="" role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{width:"100%",tableLayout:"fixed",borderCollapse:"collapse",backgroundColor:"#061626"}}>
    <tbody><tr>
      <td width="43%" style={{padding:0,verticalAlign:"middle"}}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-weekly-art="motorola" src={bannerArt("motorola")} alt="Motorola" width={529} style={imageStyle}/>
      </td>
      <td data-weekly-art="texture" style={{padding:"8px 6px",verticalAlign:"middle",backgroundColor:"#061626",backgroundImage:`url("${bannerArt("texture")}")`,backgroundSize:"100% 100%",color:"#fff",fontFamily:"Montserrat, Arial, sans-serif",fontWeight:700,fontSize:"18pt",lineHeight:1.16,overflowWrap:"anywhere"}}>
        <div>MBG Product Development Center, PDIII</div>
        <div>Weekly {program} Program Progress Letter</div>
      </td>
      <td width="2.8125%" style={{padding:0,verticalAlign:"middle"}}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-weekly-art="lenovo" src={bannerArt("lenovo")} alt="Lenovo" width={35} style={imageStyle}/>
      </td>
    </tr></tbody>
  </table>;
}
