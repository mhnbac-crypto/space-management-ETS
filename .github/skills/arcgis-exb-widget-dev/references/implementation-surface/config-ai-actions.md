# Config AI Actions

Config AI Actions are a type of action that are used to configure the widget by AI.

To implement Config AI Actions in your widget, follow these steps:
1. **Define Config AI Actions**: In your widget's manifest file, like this:
   ```json
   {
     "configAIActions": {
        "uri": "setting/config-ai-actions/your-config-actions",
        "description": "You should provide a description of what the config AI actions do.",
        "actions": [
          {
            "name": "configActionName",
            "type": "CONFIG_WIDGET",
            "description": "This config action does something specific."
          }
        ]
     }
   }
   ```

  A widget can have multiple config AI actions, and each action can have a different type. The type can be `CONFIG_WIDGET`, `SELECT_MAP`, `SELECT_DATA_SOURCE` and `SELECT_UTILITY`. A widget must have the `CONFIG_WIDGET` type to be able to configure the widget. If the widget needs to use data source, utility or map widget, it needs to have the corresponding type.

2. **Implement Config AI Actions**: You need first to identify whether the widget needs to use data source, utility or map widget. If yes, you need to implement the corresponding config AI action. Then, you need to implement the `CONFIG_WIDGET` config AI action. To implement the config AI action, you need to read the `config.ts` or `config.json` file in the widget folder if you find the `config.ts` file to understand the widget's configuration. Then, you need to read the `setting.tsx` file in the widget folder to understand how the widget's configuration is set. Finally, you need to implement the config AI action to configure the widget. The most important part is to understand how the widget's configuration and create the correct schema for the config AI action.

3. In most cases, you don't need to implement the `convertToAIConfig` function in the action file. You need this function only if the schema of the config AI action is different from the widget's configuration schema. In this case, you need to implement the `convertToAIConfig` function to convert the widget's configuration to the config AI action's schema.

4. In the action handler file, you can define an optional `description` function to provide more details about the config AI action group. The signature of the `description` function is defined by `AIActionGroupDescriptionFunction` in the `jimu-core` package.

## Action context
In the action handler file, you can define an optional `getContext` function to provide context information for the config AI actions.

## Action results
- If the action succeeds, only the `status` property is required in the action result. The `description` property is optional because the `purpose` property is good enough to describe the action execution.
- If the action fails, the `status` and `description` properties are required in the action result. The `description` property should provide a clear explanation of the failure reason.
