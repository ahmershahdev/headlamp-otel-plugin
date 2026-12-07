import { Pipeline, stages } from '../model/collector';

export function PipelineGraph({ pipelines }: { pipelines: Pipeline[] }) {
  return (
    <section className="otel-panel" aria-labelledby="otel-pipelines">
      <h2 id="otel-pipelines">Pipelines</h2>
      {pipelines.length === 0 && <p>No pipelines configured.</p>}
      {pipelines.map(pipeline => (
        <article key={pipeline.name} className="otel-lane">
          <h3>{pipeline.name}</h3>
          <div className="otel-flow">
            {stages.map((stage, index) => {
              const List = stage === 'processors' ? 'ol' : 'ul';
              return (
                <section className={`otel-stage otel-${stage}`} key={stage} aria-label={stage}>
                  {index > 0 && (
                    <span className="otel-arrow" aria-hidden="true">
                      →
                    </span>
                  )}
                  <h4>{stage}</h4>
                  {pipeline[stage].length > 0 ? (
                    <List>
                      {pipeline[stage].map((component, componentIndex) => (
                        <li key={`${component.name}-${componentIndex}`}>
                          {component.name}
                          {!component.defined && <span className="otel-warning"> · Undefined</span>}
                        </li>
                      ))}
                    </List>
                  ) : (
                    <span className="otel-muted">None</span>
                  )}
                </section>
              );
            })}
          </div>
        </article>
      ))}
    </section>
  );
}
