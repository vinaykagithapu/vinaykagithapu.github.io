import React from 'react';
import DocItemMetadata from '@theme-original/DocItem/Metadata';
import {DocStructuredData} from '@site/src/components/StructuredData';

export default function DocItemMetadataWrapper() {
  return (
    <>
      <DocItemMetadata />
      <DocStructuredData />
    </>
  );
}
