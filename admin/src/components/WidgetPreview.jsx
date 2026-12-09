import AssistantPortrait from "./AssistantPortrait";

/* Small copy of the widget's cover page. Updates as the settings change. */
export default function WidgetPreview({ settings }) {
  const colors = { "--pv-head": settings.headerColor, "--pv-main": settings.buttonColor };

  return (
    <div className="preview" style={colors}>
      <div className="preview__cover">
        <AssistantPortrait />
        <h3>{settings.coverHeading}</h3>
        <p>{settings.coverText}</p>
      </div>
      <div className="preview__sheet">
        {settings.popularQuestions.map((q, i) => (
          <div className="preview__q" key={i}>{q}</div>
        ))}
        <div className="preview__btn">Start chatting</div>
      </div>
    </div>
  );
}
